/**
 * Agent Manager
 *
 * Manages OpenClaw agent lifecycle (per-tenant independent agents)
 * by shelling out to the `openclaw` CLI.
 *
 * Key design decisions:
 * - Uses configurable binary path (OPENCLAW_BIN) because PM2's daemon
 *   environment has a stripped-down PATH that may not include openclaw.
 * - Passes explicit HOME to child processes so the CLI finds its config.
 * - After CLI operations, verifies / patches openclaw.json directly as
 *   a safety net against CLI quirks.
 * - Cleans up default workspace-{agentId} directories that the CLI may
 *   create alongside the --workspace target.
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
    this.openclawBin = config.openclawBin || 'openclaw';
    this.openclawHome = path.join(process.env.HOME || '/root', '.openclaw');
    this.config = new OpenClawConfig();

    this.execEnv = {
      ...process.env,
      HOME: process.env.HOME || '/root',
    };
  }

  _cliDefaultWorkspace(agentId) {
    return path.join(this.openclawHome, `workspace-${agentId}`);
  }

  _exec(args) {
    console.log(`[AGENT] exec: ${this.openclawBin} ${args.join(' ')}`);
    return execFileAsync(this.openclawBin, args, {
      timeout: EXEC_TIMEOUT,
      env: this.execEnv,
    });
  }

  /**
   * Create a new agent.
   *
   * 1. Run `openclaw agents add` with --workspace pointing to WORKSPACE_BASE
   * 2. If CLI also created a default workspace-{agentId} dir, move its
   *    bootstrap content into the target and remove the default dir
   * 3. Patch openclaw.json to ensure the workspace field is correct
   */
  async createAgent(agentId) {
    const targetPath = path.resolve(this.workspaceBase, agentId);
    const cliDefaultPath = this._cliDefaultWorkspace(agentId);

    const args = ['agents', 'add', agentId, '--workspace', targetPath];

    let created = true;
    try {
      const { stdout } = await this._exec(args);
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

    // Safety: if the CLI also created the default workspace-{agentId} dir,
    // merge any bootstrap files into the target and remove the default.
    if (cliDefaultPath !== targetPath && await fs.pathExists(cliDefaultPath)) {
      await fs.ensureDir(targetPath);
      const entries = await fs.readdir(cliDefaultPath);
      for (const entry of entries) {
        const src = path.join(cliDefaultPath, entry);
        const dst = path.join(targetPath, entry);
        if (!(await fs.pathExists(dst))) {
          await fs.move(src, dst);
        }
      }
      await fs.remove(cliDefaultPath);
      console.log(`[AGENT] Merged default workspace into target: ${cliDefaultPath} -> ${targetPath}`);
    }

    try {
      await this.config.upsertAgent(agentId, { workspace: targetPath });
      console.log(`[AGENT] Config workspace verified for "${agentId}": ${targetPath}`);
    } catch (err) {
      console.error(`[AGENT] Failed to update config for "${agentId}":`, err.message);
    }

    return { created, agentId, existed: !created };
  }

  /**
   * Delete an agent.
   *
   * 1. Run `openclaw agents delete` (best-effort)
   * 2. Remove the agent from openclaw.json if CLI didn't clean it up
   * 3. Remove leftover CLI state dirs and default workspace dir
   */
  async deleteAgent(agentId) {
    try {
      const { stdout } = await this._exec(['agents', 'delete', agentId, '--force']);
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

    const dirsToClean = [
      this.config.agentStateDir(agentId),
      this._cliDefaultWorkspace(agentId),
    ];

    for (const dir of dirsToClean) {
      try {
        if (await fs.pathExists(dir)) {
          await fs.remove(dir);
          console.log(`[AGENT] Removed leftover dir: ${dir}`);
        }
      } catch (err) {
        console.error(`[AGENT] Failed to remove ${dir}:`, err.message);
      }
    }

    return true;
  }

  /**
   * List all agents via `openclaw agents list`.
   */
  async listAgents() {
    try {
      const { stdout } = await this._exec(['agents', 'list']);
      return stdout.trim();
    } catch (error) {
      console.error('[AGENT] Failed to list agents:', error.stderr || error.message);
      return '';
    }
  }
}

module.exports = AgentManager;
