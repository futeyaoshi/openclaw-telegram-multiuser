/**
 * Agent Manager
 *
 * Manages OpenClaw agent lifecycle (per-tenant independent agents)
 * by shelling out to the `openclaw` CLI, then verifying / fixing
 * the resulting openclaw.json entries directly.
 *
 * The CLI operates on the local config (~/.openclaw/openclaw.json).
 * Gateway URL/token are configured there, not passed per-command.
 */

const path = require('path');
const fs = require('fs-extra');
const { execFile } = require('child_process');
const { promisify } = require('util');
const OpenClawConfig = require('./openclawConfig');

const execFileAsync = promisify(execFile);

const EXEC_TIMEOUT = 30000;

class AgentManager {
  constructor(config) {
    this.workspaceBase = config.workspaceBase || '~/.openclaw/multiuser-workspaces';
    this.config = new OpenClawConfig();
  }

  /**
   * Create a new agent via `openclaw agents add`, then verify that
   * the workspace path recorded in openclaw.json is correct.
   * Pre-creates the workspace directory so it exists regardless of
   * whether the CLI honours the --workspace flag.
   */
  async createAgent(agentId) {
    const workspacePath = path.resolve(this.workspaceBase, agentId);

    await fs.ensureDir(workspacePath);

    const args = [
      'agents', 'add', agentId,
      '--workspace', workspacePath
    ];

    let created = true;
    try {
      const { stdout } = await execFileAsync('openclaw', args, { timeout: EXEC_TIMEOUT });
      console.log(`[AGENT] Created agent "${agentId}": ${stdout.trim()}`);
    } catch (error) {
      const msg = (error.stderr || error.message || '').toLowerCase();
      if (msg.includes('already exists') || msg.includes('duplicate')) {
        console.log(`[AGENT] Agent "${agentId}" already exists, skipping creation`);
        created = false;
      } else {
        console.error(`[AGENT] Failed to create agent "${agentId}":`, error.stderr || error.message);
        throw new Error(`Agent creation failed: ${error.stderr || error.message}`);
      }
    }

    try {
      await this.config.upsertAgent(agentId, { workspace: workspacePath });
      console.log(`[AGENT] Verified workspace path for "${agentId}": ${workspacePath}`);
    } catch (err) {
      console.error(`[AGENT] Failed to verify config for "${agentId}":`, err.message);
    }

    return { created, agentId, existed: !created };
  }

  /**
   * Delete an agent via `openclaw agents delete`, then ensure
   * the entry is removed from openclaw.json and clean up any
   * leftover state directories.
   */
  async deleteAgent(agentId) {
    const args = ['agents', 'delete', agentId, '--force'];

    try {
      const { stdout } = await execFileAsync('openclaw', args, { timeout: EXEC_TIMEOUT });
      console.log(`[AGENT] CLI deleted agent "${agentId}": ${stdout.trim()}`);
    } catch (error) {
      console.error(`[AGENT] CLI delete for "${agentId}" failed (continuing cleanup):`, error.stderr || error.message);
    }

    try {
      const removed = await this.config.removeAgent(agentId);
      if (removed) {
        console.log(`[AGENT] Cleaned agent "${agentId}" from openclaw.json`);
      }
    } catch (err) {
      console.error(`[AGENT] Failed to clean config for "${agentId}":`, err.message);
    }

    try {
      const stateDir = this.config.agentStateDir(agentId);
      if (await fs.pathExists(stateDir)) {
        await fs.remove(stateDir);
        console.log(`[AGENT] Removed state dir: ${stateDir}`);
      }
    } catch (err) {
      console.error(`[AGENT] Failed to remove state dir for "${agentId}":`, err.message);
    }

    return true;
  }

  /**
   * List all agents via `openclaw agents list`.
   */
  async listAgents() {
    const args = ['agents', 'list'];

    try {
      const { stdout } = await execFileAsync('openclaw', args, { timeout: EXEC_TIMEOUT });
      return stdout.trim();
    } catch (error) {
      console.error('[AGENT] Failed to list agents:', error.stderr || error.message);
      return '';
    }
  }
}

module.exports = AgentManager;
