/**
 * Admin Handler
 *
 * Registers admin-only inline-keyboard menus and callback handlers
 * for the Telegram bot: dashboard, user list, user detail, tier
 * management, quota, ban/unban, broadcast, and system info.
 */

const path = require('path');
const fs = require('fs-extra');

const USERS_PER_PAGE = 8;

class AdminHandler {
  /**
   * @param {{ bot, db, quota, workspace, agentManager, config, pendingActions }} deps
   */
  constructor({ bot, db, quota, workspace, agentManager, config, pendingActions }) {
    this.bot = bot;
    this.db = db;
    this.quota = quota;
    this.workspace = workspace;
    this.agentManager = agentManager;
    this.config = config;
    this.pendingActions = pendingActions;
    this.startTime = Date.now();

    this.registerCallbacks();
  }

  isAdmin(userId) {
    return this.config.adminIds.includes(userId);
  }

  // ==================== Keyboards ====================

  dashboardKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '📊 统计概览', callback_data: 'admin:stats' },
          { text: '👥 用户列表', callback_data: 'admin:users:0' },
        ],
        [
          { text: '🔍 搜索用户', callback_data: 'admin:search' },
          { text: '📢 全员广播', callback_data: 'admin:broadcast' },
        ],
        [
          { text: '🖥️ 系统信息', callback_data: 'admin:sysinfo' },
        ],
      ],
    };
  }

  backToDashboard() {
    return [[{ text: '« 返回管理面板', callback_data: 'admin:dashboard' }]];
  }

  userDetailKeyboard(userId) {
    const user = this.db.getUser(userId);
    const banLabel = user && user.is_banned ? '✅ 解封' : '🚫 封禁';
    return {
      inline_keyboard: [
        [
          { text: '💰 增加配额', callback_data: `admin:addquota:${userId}` },
          { text: '🎖️ 修改等级', callback_data: `admin:tier:${userId}` },
        ],
        [
          { text: banLabel, callback_data: `admin:ban:${userId}` },
          { text: '♻️ 重置空间', callback_data: `admin:resetws:${userId}` },
        ],
        [
          { text: '🗑️ 删除用户', callback_data: `admin:deluser:${userId}` },
        ],
        ...this.backToDashboard(),
      ],
    };
  }

  // ==================== Render helpers ====================

  async renderDashboard(ctx, method = 'edit') {
    const stats = await this.db.getGlobalStats();
    const text =
      `🔧 *管理员面板*\n\n` +
      `👥 *用户统计*\n` +
      `• 总用户数: ${stats.totalUsers}\n` +
      `• 活跃用户(7天): ${stats.activeUsers}\n` +
      `• 今日活跃: ${stats.todayActive}\n\n` +
      `📊 *使用统计*\n` +
      `• 总消息数: ${fmt(stats.totalMessages)}\n` +
      `• 总Token消耗: ${fmt(stats.totalTokens)}\n` +
      `• 今日消息: ${fmt(stats.todayMessages)}\n\n` +
      `请选择操作：`;

    const opts = { parse_mode: 'Markdown', reply_markup: this.dashboardKeyboard() };
    if (method === 'edit') {
      return ctx.editMessageText(text, opts).catch(() => ctx.reply(text, opts));
    }
    return ctx.reply(text, opts);
  }

  async renderStats(ctx) {
    const stats = await this.db.getGlobalStats();
    const text =
      `📊 *全局统计*\n\n` +
      `👥 总用户数: ${stats.totalUsers}\n` +
      `🟢 活跃用户(7天): ${stats.activeUsers}\n` +
      `📅 今日活跃: ${stats.todayActive}\n\n` +
      `💬 总消息数: ${fmt(stats.totalMessages)}\n` +
      `🔥 今日消息: ${fmt(stats.todayMessages)}\n` +
      `💰 总Token消耗: ${fmt(stats.totalTokens)}`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🔄 刷新', callback_data: 'admin:stats' }],
          ...this.backToDashboard(),
        ],
      },
    }).catch(() => {});
  }

  async renderUserList(ctx, page = 0) {
    const total = this.db.getUserCount();
    const totalPages = Math.max(1, Math.ceil(total / USERS_PER_PAGE));
    const safePage = Math.max(0, Math.min(page, totalPages - 1));
    const users = this.db.getUsers(safePage * USERS_PER_PAGE, USERS_PER_PAGE);

    if (users.length === 0) {
      return ctx.editMessageText('暂无用户。', {
        reply_markup: { inline_keyboard: this.backToDashboard() },
      }).catch(() => {});
    }

    let text = `👥 *用户列表* (${safePage + 1}/${totalPages}，共 ${total} 人)\n\n`;
    for (const u of users) {
      const name = u.username ? `@${u.username}` : (u.first_name || String(u.telegram_id));
      const status = u.is_banned ? '🚫' : '✅';
      text += `${status} ${name} | \`${u.telegram_id}\` | ${u.tier}\n`;
    }

    const navRow = [];
    if (safePage > 0) {
      navRow.push({ text: '« 上一页', callback_data: `admin:users:${safePage - 1}` });
    }
    navRow.push({ text: `${safePage + 1}/${totalPages}`, callback_data: 'noop' });
    if (safePage < totalPages - 1) {
      navRow.push({ text: '下一页 »', callback_data: `admin:users:${safePage + 1}` });
    }

    const userButtons = users.map(u => {
      const label = u.username ? `@${u.username}` : (u.first_name || String(u.telegram_id));
      return [{ text: label, callback_data: `admin:detail:${u.telegram_id}` }];
    });

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          ...userButtons,
          navRow,
          ...this.backToDashboard(),
        ],
      },
    }).catch(() => {});
  }

  async renderUserDetail(ctx, targetId) {
    const details = this.db.getUserDetails(targetId);
    if (!details) {
      return ctx.editMessageText(`❌ 用户 ${targetId} 不存在`, {
        reply_markup: { inline_keyboard: this.backToDashboard() },
      }).catch(() => {});
    }

    const { user, quota, recentUsage } = details;
    const last7 = (recentUsage || []).slice(0, 7);
    const recentTokens = last7.reduce((s, r) => s + (r.tokens_used || 0), 0);

    const statusText = user.is_banned ? '🚫 已封禁' : '✅ 正常';
    const name = user.username ? `@${user.username}` : (user.first_name || '无');
    const text =
      `👤 *用户详情*\n\n` +
      `名称: ${name}\n` +
      `ID: \`${user.telegram_id}\`\n` +
      `姓名: ${user.first_name || ''} ${user.last_name || ''}\n` +
      `等级: ${user.tier} | 状态: ${statusText}\n\n` +
      `💰 *配额*\n` +
      `• 总量: ${fmt(quota?.total_quota || 0)}\n` +
      `• 已用: ${fmt(quota?.used_quota || 0)}\n` +
      `• 今日: ${fmt(quota?.daily_used || 0)} / ${fmt(quota?.daily_limit || 0)}\n\n` +
      `📊 近7天 Token: ${fmt(recentTokens)}\n` +
      `💬 消息数: ${user.message_count} | 会话数: ${user.session_count}\n` +
      `📅 注册: ${user.created_at}\n` +
      `⏰ 活跃: ${user.last_active}`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: this.userDetailKeyboard(targetId),
    }).catch(() =>
      ctx.reply(text, { parse_mode: 'Markdown', reply_markup: this.userDetailKeyboard(targetId) })
    );
  }

  async renderTierSelect(ctx, targetId) {
    const tiers = ['free', 'basic', 'pro', 'vip', 'unlimited'];
    const user = this.db.getUser(targetId);
    const current = user?.tier || 'free';

    const text = `🎖️ *修改用户等级*\n\nUser: \`${targetId}\`\n当前等级: *${current}*\n\n选择新等级：`;

    const buttons = tiers.map(t => ({
      text: t === current ? `[${t}]` : t,
      callback_data: `admin:settier:${targetId}:${t}`,
    }));

    const rows = [];
    for (let i = 0; i < buttons.length; i += 3) {
      rows.push(buttons.slice(i, i + 3));
    }
    rows.push([{ text: '« 返回用户详情', callback_data: `admin:detail:${targetId}` }]);

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: rows },
    }).catch(() => {});
  }

  async renderSysInfo(ctx) {
    const uptimeSec = Math.floor((Date.now() - this.startTime) / 1000);
    const h = Math.floor(uptimeSec / 3600);
    const m = Math.floor((uptimeSec % 3600) / 60);
    const s = uptimeSec % 60;
    const uptime = `${h}h ${m}m ${s}s`;

    let dbSize = 'N/A';
    try {
      const stat = await fs.stat(this.config.dbPath);
      dbSize = formatBytes(stat.size);
    } catch (_) { /* ignore */ }

    let wsSize = 'N/A';
    try {
      const entries = await fs.readdir(this.config.workspaceBase);
      wsSize = `${entries.length} workspaces`;
    } catch (_) { /* ignore */ }

    const text =
      `🖥️ *系统信息*\n\n` +
      `• Bot 运行时间: ${uptime}\n` +
      `• Node.js: ${process.version}\n` +
      `• 数据库大小: ${dbSize}\n` +
      `• 工作空间: ${wsSize}\n` +
      `• Gateway: \`${this.config.openclawGatewayUrl}\`\n` +
      `• 流式传输: ${this.config.enableStreaming ? '已开启' : '已关闭'}`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🔄 刷新', callback_data: 'admin:sysinfo' }],
          ...this.backToDashboard(),
        ],
      },
    }).catch(() => {});
  }

  // ==================== Pending-action text handler ====================

  /**
   * Called from the main message handler when a pending admin action exists.
   * Returns true if it consumed the message, false otherwise.
   */
  async handlePendingAction(ctx) {
    const userId = ctx.from.id;
    if (!this.isAdmin(userId)) return false;

    const pending = this.pendingActions.get(userId);
    if (!pending) return false;

    const text = (ctx.message.text || '').trim();

    switch (pending.action) {
      case 'admin_search': {
        this.pendingActions.clear(userId);
        if (!text) {
          await ctx.reply('❌ 请输入用户 ID 或用户名。');
          return true;
        }
        const results = this.db.searchUser(text);
        if (results.length === 0) {
          await ctx.reply('未找到匹配的用户。', {
            reply_markup: { inline_keyboard: this.backToDashboard() },
          });
          return true;
        }
        if (results.length === 1) {
          await this.renderUserDetail(ctx, results[0].telegram_id);
          return true;
        }
        let msg = `🔍 *搜索结果* (${results.length} 条)\n\n`;
        const buttons = results.slice(0, 10).map(u => {
          const name = u.username ? `@${u.username}` : (u.first_name || String(u.telegram_id));
          msg += `• ${name} — \`${u.telegram_id}\`\n`;
          return [{ text: name, callback_data: `admin:detail:${u.telegram_id}` }];
        });
        buttons.push(...this.backToDashboard());
        await ctx.reply(msg, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: buttons } });
        return true;
      }

      case 'admin_addquota': {
        this.pendingActions.clear(userId);
        const amount = parseInt(text, 10);
        if (isNaN(amount) || amount <= 0) {
          await ctx.reply('❌ 请输入一个正整数。');
          return true;
        }
        const targetId = pending.targetId;
        const targetUser = this.db.getUser(targetId);
        if (!targetUser) {
          await ctx.reply(`❌ 用户 ${targetId} 不存在`);
          return true;
        }
        const newQuota = await this.quota.addQuota(targetId, amount);
        await ctx.reply(
          `✅ 已为用户 \`${targetId}\` 增加 ${fmt(amount)} Token 配额\n` +
          `当前剩余: ${fmt(newQuota.remaining)}`,
          { parse_mode: 'Markdown' }
        );
        return true;
      }

      case 'admin_broadcast': {
        this.pendingActions.clear(userId);
        if (!text) {
          await ctx.reply('❌ 广播内容不能为空。');
          return true;
        }
        this.pendingActions.set(userId, { action: 'admin_broadcast_confirm', message: text });
        await ctx.reply(
          `📢 *广播预览*\n\n${text}\n\n确认发送给所有用户？`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ 确认发送', callback_data: 'admin:broadcast:confirm' },
                  { text: '❌ 取消', callback_data: 'admin:dashboard' },
                ],
              ],
            },
          }
        );
        return true;
      }

      default:
        this.pendingActions.clear(userId);
        return false;
    }
  }

  // ==================== Callbacks ====================

  registerCallbacks() {
    // Guard: all admin callbacks require admin role
    const guard = (handler) => async (ctx) => {
      if (!this.isAdmin(ctx.from.id)) {
        return ctx.answerCbQuery('❌ 无权限', { show_alert: true });
      }
      await ctx.answerCbQuery();
      return handler.call(this, ctx);
    };

    this.bot.action('noop', (ctx) => ctx.answerCbQuery());

    this.bot.action('admin:dashboard', guard(async (ctx) => {
      this.pendingActions.clear(ctx.from.id);
      await this.renderDashboard(ctx, 'edit');
    }));

    this.bot.action('admin:stats', guard(async (ctx) => {
      await this.renderStats(ctx);
    }));

    this.bot.action(/^admin:users:(\d+)$/, guard(async (ctx) => {
      const page = parseInt(ctx.match[1], 10);
      await this.renderUserList(ctx, page);
    }));

    this.bot.action('admin:search', guard(async (ctx) => {
      this.pendingActions.set(ctx.from.id, { action: 'admin_search' });
      await ctx.editMessageText(
        '🔍 请输入要搜索的用户 ID 或 @用户名：',
        { reply_markup: { inline_keyboard: this.backToDashboard() } }
      ).catch(() => {});
    }));

    this.bot.action(/^admin:detail:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      await this.renderUserDetail(ctx, targetId);
    }));

    // --- Tier ---
    this.bot.action(/^admin:tier:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      await this.renderTierSelect(ctx, targetId);
    }));

    this.bot.action(/^admin:settier:(\d+):(\w+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      const newTier = ctx.match[2];
      try {
        await this.quota.upgradeTier(targetId, newTier);
        await ctx.editMessageText(
          `✅ 用户 \`${targetId}\` 等级已修改为 *${newTier}*`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '« 返回用户详情', callback_data: `admin:detail:${targetId}` }],
              ],
            },
          }
        ).catch(() => {});
      } catch (e) {
        await ctx.editMessageText(`❌ ${e.message}`).catch(() => {});
      }
    }));

    // --- Add Quota ---
    this.bot.action(/^admin:addquota:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      this.pendingActions.set(ctx.from.id, { action: 'admin_addquota', targetId });
      await ctx.editMessageText(
        `💰 为用户 \`${targetId}\` 增加配额\n\n请输入要增加的 Token 数量（正整数）：`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '« 取消', callback_data: `admin:detail:${targetId}` }],
            ],
          },
        }
      ).catch(() => {});
    }));

    // --- Ban / Unban ---
    this.bot.action(/^admin:ban:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      const user = this.db.getUser(targetId);
      if (!user) {
        return ctx.editMessageText(`❌ 用户 ${targetId} 不存在`).catch(() => {});
      }

      if (user.is_banned) {
        this.db.unbanUser(targetId);
        await ctx.editMessageText(
          `✅ 用户 \`${targetId}\` 已解封`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '« 返回用户详情', callback_data: `admin:detail:${targetId}` }],
              ],
            },
          }
        ).catch(() => {});
      } else {
        await ctx.editMessageText(
          `⚠️ 确定要封禁用户 \`${targetId}\` 吗？`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ 确认封禁', callback_data: `admin:confirmban:${targetId}` },
                  { text: '❌ 取消', callback_data: `admin:detail:${targetId}` },
                ],
              ],
            },
          }
        ).catch(() => {});
      }
    }));

    this.bot.action(/^admin:confirmban:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      this.db.banUser(targetId);
      await ctx.editMessageText(
        `✅ 用户 \`${targetId}\` 已封禁`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '« 返回用户详情', callback_data: `admin:detail:${targetId}` }],
            ],
          },
        }
      ).catch(() => {});
    }));

    // --- Reset Workspace ---
    this.bot.action(/^admin:resetws:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      await ctx.editMessageText(
        `⚠️ 确定要重置用户 \`${targetId}\` 的工作空间吗？\n这将清除所有数据。`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ 确认重置', callback_data: `admin:confirmreset:${targetId}` },
                { text: '❌ 取消', callback_data: `admin:detail:${targetId}` },
              ],
            ],
          },
        }
      ).catch(() => {});
    }));

    this.bot.action(/^admin:confirmreset:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      await this.workspace.reset(targetId);
      await this.db.clearHistory(targetId);
      const user = this.db.getUser(targetId);
      if (user) {
        const newCount = (user.session_count || 0) + 1;
        this.db.updateUser(targetId, { sessionCount: newCount });
      }
      await ctx.editMessageText(
        `✅ 用户 \`${targetId}\` 的工作空间已重置`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '« 返回用户详情', callback_data: `admin:detail:${targetId}` }],
            ],
          },
        }
      ).catch(() => {});
    }));

    // --- Delete User ---
    this.bot.action(/^admin:deluser:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      await ctx.editMessageText(
        `🗑️ *确认删除用户 \`${targetId}\`*\n\n` +
        `此操作将删除：\n• 用户数据\n• 工作空间\n• 所有历史记录\n\n` +
        `⚠️ 此操作不可恢复！`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🗑️ 确认删除', callback_data: `admin:confirmdel:${targetId}` },
                { text: '❌ 取消', callback_data: `admin:detail:${targetId}` },
              ],
            ],
          },
        }
      ).catch(() => {});
    }));

    this.bot.action(/^admin:confirmdel:(\d+)$/, guard(async (ctx) => {
      const targetId = parseInt(ctx.match[1], 10);
      try {
        await this.workspace.delete(targetId);
      } catch (_) { /* workspace may not exist */ }
      try {
        const agentId = this.db.getAgentId(targetId) || `user_${targetId}`;
        await this.agentManager.deleteAgent(agentId);
      } catch (_) { /* agent may not exist */ }
      this.db.deleteUser(targetId);

      await ctx.editMessageText(
        `✅ 用户 \`${targetId}\` 已完全删除`,
        {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: this.backToDashboard() },
        }
      ).catch(() => {});
    }));

    // --- Broadcast ---
    this.bot.action('admin:broadcast', guard(async (ctx) => {
      this.pendingActions.set(ctx.from.id, { action: 'admin_broadcast' });
      await ctx.editMessageText(
        '📢 *全员广播*\n\n请输入要广播的消息内容：',
        {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: this.backToDashboard() },
        }
      ).catch(() => {});
    }));

    this.bot.action('admin:broadcast:confirm', guard(async (ctx) => {
      const pending = this.pendingActions.get(ctx.from.id);
      if (!pending || pending.action !== 'admin_broadcast_confirm' || !pending.message) {
        return ctx.editMessageText('❌ 广播内容已过期，请重新操作。').catch(() => {});
      }
      this.pendingActions.clear(ctx.from.id);

      const message = pending.message;
      const userIds = this.db.getAllActiveUsers();

      await ctx.editMessageText('📢 正在发送广播...').catch(() => {});

      let sent = 0;
      let failed = 0;
      for (const uid of userIds) {
        try {
          await ctx.telegram.sendMessage(uid, `📢 *管理员通知*\n\n${message}`, {
            parse_mode: 'Markdown',
          });
          sent++;
        } catch (_) {
          failed++;
        }
      }

      await ctx.editMessageText(
        `📢 *广播完成*\n\n✅ 成功: ${sent}\n❌ 失败: ${failed}\n📊 总计: ${userIds.length}`,
        {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: this.backToDashboard() },
        }
      ).catch(() => {});
    }));

    // --- System Info ---
    this.bot.action('admin:sysinfo', guard(async (ctx) => {
      await this.renderSysInfo(ctx);
    }));
  }
}

// ==================== Utility ====================

function fmt(num) {
  if (num === Infinity || num === undefined || num === null) return '无限';
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return String(num);
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = AdminHandler;
