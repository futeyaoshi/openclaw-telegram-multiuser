/**
 * Menu Handler
 *
 * Registers user-facing inline-keyboard menus and their callback handlers.
 */

class MenuHandler {
  constructor({ bot, db, quota, workspace }) {
    this.bot = bot;
    this.db = db;
    this.quota = quota;
    this.workspace = workspace;

    this.registerCallbacks();
  }

  // ==================== Keyboards ====================

  mainMenuKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '🔄 新会话', callback_data: 'menu:newsession' },
          { text: '📊 我的状态', callback_data: 'menu:status' },
        ],
        [
          { text: '🛠️ 技能管理', callback_data: 'menu:skills' },
          { text: '❓ 帮助', callback_data: 'menu:help' },
        ],
        [
          { text: '♻️ 重置工作空间', callback_data: 'menu:reset' },
        ],
      ],
    };
  }

  backToMenuKeyboard() {
    return {
      inline_keyboard: [
        [{ text: '« 返回主菜单', callback_data: 'menu:main' }],
      ],
    };
  }

  // ==================== Render helpers ====================

  async renderMainMenu(ctx, method = 'edit') {
    const userId = ctx.from.id;
    const quotaInfo = await this.quota.getQuotaInfo(userId);
    const text =
      `🚀 *OpenClaw 分身 — 主菜单*\n\n` +
      `👤 用户ID: \`${userId}\`\n` +
      `💰 Token: ${fmt(quotaInfo.remaining)} / ${fmt(quotaInfo.total)}\n` +
      `📅 今日: ${fmt(quotaInfo.dailyUsed)} / ${fmt(quotaInfo.dailyLimit)}\n\n` +
      `直接发送消息即可开始对话，或使用下方菜单：`;

    const opts = { parse_mode: 'Markdown', reply_markup: this.mainMenuKeyboard() };
    if (method === 'edit') {
      return ctx.editMessageText(text, opts).catch(() => ctx.reply(text, opts));
    }
    return ctx.reply(text, opts);
  }

  async renderStatus(ctx) {
    const userId = ctx.from.id;
    const user = this.db.getUser(userId);
    const quotaInfo = await this.quota.getQuotaInfo(userId);
    const wsInfo = await this.workspace.getInfo(userId);

    const text =
      `📊 *你的状态*\n\n` +
      `👤 用户ID: \`${userId}\`\n` +
      `📅 注册时间: ${new Date(user.created_at).toLocaleDateString('zh-CN')}\n` +
      `⏰ 最后活跃: ${new Date(user.last_active).toLocaleString('zh-CN')}\n\n` +
      `📁 *工作空间*\n` +
      `• 路径: \`${wsInfo.shortPath}\`\n` +
      `• 大小: ${wsInfo.size}\n` +
      `• 文件数: ${wsInfo.fileCount}\n\n` +
      `💰 *Token 配额*\n` +
      `• 等级: ${quotaInfo.tier}\n` +
      `• 总量: ${fmt(quotaInfo.total)}\n` +
      `• 已用: ${fmt(quotaInfo.used)}\n` +
      `• 剩余: ${fmt(quotaInfo.remaining)}\n` +
      `• 今日: ${fmt(quotaInfo.dailyUsed)} / ${fmt(quotaInfo.dailyLimit)}\n\n` +
      `📝 *消息统计*\n` +
      `• 总消息数: ${user.message_count || 0}\n` +
      `• 会话数: ${user.session_count || 0}`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: this.backToMenuKeyboard(),
    }).catch(() =>
      ctx.reply(text, { parse_mode: 'Markdown', reply_markup: this.backToMenuKeyboard() })
    );
  }

  async renderSkills(ctx) {
    const userId = ctx.from.id;
    const wsInfo = await this.workspace.getInfo(userId);

    const text =
      `🛠️ *技能管理*\n\n` +
      `当前已安装技能:\n` +
      (wsInfo.skills.length > 0
        ? wsInfo.skills.map(s => `• ${s}`).join('\n')
        : '• 无') +
      `\n\n` +
      `📝 *安装技能：*\n` +
      `发送 \`install skill <技能名>\`\n\n` +
      `📦 *可用技能：*\n` +
      `• binance-spot - 币安现货交易\n` +
      `• okx-dex-swap - OKX DEX 兑换\n` +
      `• crypto-price - 加密货币价格\n` +
      `• weather - 天气查询`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: this.backToMenuKeyboard(),
    }).catch(() =>
      ctx.reply(text, { parse_mode: 'Markdown', reply_markup: this.backToMenuKeyboard() })
    );
  }

  async renderHelp(ctx) {
    const text =
      `❓ *帮助中心*\n\n` +
      `*基础命令：*\n` +
      `/start - 主菜单\n` +
      `/status - 查看状态\n` +
      `/skills - 技能管理\n` +
      `/newsession - 新建会话\n` +
      `/reset - 重置工作空间\n` +
      `/help - 显示帮助\n\n` +
      `*高级功能：*\n` +
      `• 发送图片 - AI 可以识别和分析\n` +
      `• 发送文件 - AI 可以读取和处理\n` +
      `• 代码问题 - AI 可以编写和解释代码\n\n` +
      `*配额说明：*\n` +
      `• 免费用户: 100K/天, 100K 总量\n` +
      `• 升级配额请联系管理员\n\n` +
      `*隐私说明：*\n` +
      `• 每个用户的数据完全隔离\n` +
      `• 对话记录仅你自己可见\n` +
      `• 工作空间独立存储`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: this.backToMenuKeyboard(),
    }).catch(() =>
      ctx.reply(text, { parse_mode: 'Markdown', reply_markup: this.backToMenuKeyboard() })
    );
  }

  async renderNewSessionConfirm(ctx) {
    const text =
      `🔄 *新建会话*\n\n` +
      `这将开启一个全新的对话上下文。\n` +
      `你的工作空间和技能不受影响。\n\n` +
      `确定要新建会话吗？`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ 确认新建', callback_data: 'session:new:confirm' },
            { text: '❌ 取消', callback_data: 'menu:main' },
          ],
        ],
      },
    }).catch(() => {});
  }

  async renderResetConfirm(ctx) {
    const text =
      `⚠️ *确认重置*\n\n` +
      `这将清除所有数据，包括：\n` +
      `• 对话历史\n` +
      `• 已安装技能\n` +
      `• 自定义配置\n\n` +
      `确定要重置吗？`;

    await ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ 确认重置', callback_data: 'reset:confirm' },
            { text: '❌ 取消', callback_data: 'menu:main' },
          ],
        ],
      },
    }).catch(() => {});
  }

  // ==================== Callbacks ====================

  registerCallbacks() {
    this.bot.action('menu:main', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderMainMenu(ctx, 'edit');
    });

    this.bot.action('menu:status', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderStatus(ctx);
    });

    this.bot.action('menu:skills', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderSkills(ctx);
    });

    this.bot.action('menu:help', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderHelp(ctx);
    });

    this.bot.action('menu:newsession', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderNewSessionConfirm(ctx);
    });

    this.bot.action('menu:reset', async (ctx) => {
      await ctx.answerCbQuery();
      await this.renderResetConfirm(ctx);
    });

    this.bot.action('session:new:confirm', async (ctx) => {
      await ctx.answerCbQuery();
      const userId = ctx.from.id;
      const user = this.db.getUser(userId);
      const newCount = (user.session_count || 0) + 1;
      this.db.updateUser(userId, { sessionCount: newCount });

      await ctx.editMessageText(
        `✅ 新会话已创建！（Session #${newCount}）\n\n直接发送消息开始新对话。`,
        { reply_markup: this.backToMenuKeyboard() }
      ).catch(() => {});
    });

    this.bot.action('reset:confirm', async (ctx) => {
      await ctx.answerCbQuery();
      const userId = ctx.from.id;

      await this.workspace.reset(userId);
      await this.db.clearHistory(userId);

      const user = this.db.getUser(userId);
      const newCount = (user.session_count || 0) + 1;
      this.db.updateUser(userId, { sessionCount: newCount });

      await ctx.editMessageText(
        `✅ 工作空间已重置完成！\n会话已刷新 (Session #${newCount})`,
        { reply_markup: this.backToMenuKeyboard() }
      ).catch(() => {});
    });
  }
}

// ==================== Utility ====================

function fmt(num) {
  if (num === Infinity) return '无限';
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return String(num);
}

module.exports = MenuHandler;
