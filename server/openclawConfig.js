/**
 * OpenClaw Config Manager
 *
 * Reads and writes ~/.openclaw/openclaw.json (JSON5 format) to manage
 * the agents.list array directly, working around CLI quirks where
 * workspace paths or deletions aren't applied correctly.
 */

const path = require('path');
const fs = require('fs-extra');
const JSON5 = require('json5');

const DEFAULT_CONFIG_PATH = path.join(
  process.env.HOME || '/root',
  '.openclaw',
  'openclaw.json'
);

class OpenClawConfig {
  constructor(configPath) {
    this.configPath = configPath || process.env.OPENCLAW_CONFIG_PATH || DEFAULT_CONFIG_PATH;
  }

  async read() {
    try {
      const raw = await fs.readFile(this.configPath, 'utf-8');
      return JSON5.parse(raw);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return {};
      }
      throw new Error(`Failed to read openclaw config: ${err.message}`);
    }
  }

  async write(config) {
    await fs.ensureDir(path.dirname(this.configPath));
    const data = JSON.stringify(config, null, 2) + '\n';
    await fs.writeFile(this.configPath, data, 'utf-8');
  }

  /**
   * Return the agent entry from agents.list matching the given id, or null.
   */
  async findAgent(agentId) {
    const config = await this.read();
    const list = config.agents?.list;
    if (!Array.isArray(list)) return null;
    return list.find(a => a.id === agentId) || null;
  }

  /**
   * Ensure an agent entry exists in agents.list with the given fields.
   * Creates the agents/list structure if missing; updates workspace if
   * the agent already exists.
   */
  async upsertAgent(agentId, fields = {}) {
    const config = await this.read();

    if (!config.agents) config.agents = {};
    if (!Array.isArray(config.agents.list)) config.agents.list = [];

    const idx = config.agents.list.findIndex(a => a.id === agentId);
    if (idx >= 0) {
      Object.assign(config.agents.list[idx], fields);
    } else {
      config.agents.list.push({ id: agentId, ...fields });
    }

    await this.write(config);
    return config;
  }

  /**
   * Remove an agent from agents.list by id.
   * Returns true if the agent was found and removed.
   */
  async removeAgent(agentId) {
    const config = await this.read();
    const list = config.agents?.list;
    if (!Array.isArray(list)) return false;

    const before = list.length;
    config.agents.list = list.filter(a => a.id !== agentId);

    if (config.agents.list.length < before) {
      await this.write(config);
      console.log(`[CONFIG] Removed agent "${agentId}" from openclaw.json`);
      return true;
    }
    return false;
  }

  /**
   * Path to the agent's state directory managed by the openclaw CLI.
   */
  agentStateDir(agentId) {
    const openclawHome = path.dirname(this.configPath);
    return path.join(openclawHome, 'agents', agentId);
  }
}

module.exports = OpenClawConfig;
