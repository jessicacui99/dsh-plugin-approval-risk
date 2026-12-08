/**
 * Client half of @local/approval-risk.
 *
 * DSH renders an approval card whenever an operation needs permission. The card
 * shows the command, but not what the command actually does. This module takes
 * over the card's optional detail region (`conversation.approval.detail`) and
 * renders the command together with a plain-language risk note: what kind of
 * command it is, what it can touch, what permission this call is asking for,
 * and what to do when unsure.
 *
 * Everything is computed locally from the tool-call arguments with a small rule
 * set — nothing is sent anywhere and no model is called, so the note appears at
 * the same moment as the card.
 */
window.__ModuleLoader__.load({
  id: '@local/approval-risk',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'approval-risk';
    const SLOT = 'conversation.approval.detail';
    const MAX_RISKS = 3;

    // ---------------------------------------------------------------- copy ---

    const zh = {
      'level.high': '高风险',
      'level.medium': '需留意',
      'level.low': '低风险',

      'note.bash': '助手要执行一条 shell 命令',
      'note.write': '助手要写入一个文件',
      'note.edit': '助手要修改一个文件',
      'note.generic': '助手要用 {tool} 工具执行一次操作',

      'risk.rmRoot': '递归删除根目录、主目录或通配符，会清空系统文件或你的个人文件。',
      'risk.rmRecursive': '递归删除文件，不经过废纸篓，删除后无法撤销。',
      'risk.findDelete': '批量删除匹配到的文件，删除前不会逐个确认。',
      'risk.sudo': '以管理员（root）身份运行，影响范围不再受当前用户限制。',
      'risk.pipeShell': '下载远程脚本并立即执行，执行前你看不到脚本内容。',
      'risk.disk': '直接写磁盘或分区，可能损坏数据且无法恢复。',
      'risk.perms': '修改文件权限或所有者，可能让其他程序获得访问权。',
      'risk.gitDestroy': '强制推送或丢弃本地改动，可能覆盖远端历史、丢失未提交的工作。',
      'risk.secrets': '可能读到 SSH 私钥、令牌或 .env 里的密钥。',
      'risk.system': '修改系统级设置或开机启动项，影响整台电脑。',
      'risk.install': '全局安装软件包，改动的是系统级环境而不是单个项目。',
      'risk.network': '会访问网络，可能从外部下载内容或把本地内容发送出去。',
      'risk.remote': '连接远程主机，命令可能在另一台机器上执行。',
      'risk.kill': '强制结束进程，正在运行的程序可能丢失未保存的数据。',
      'risk.evaluation': '执行经过编码或拼接的代码，真实行为无法从字面上看出。',
      'risk.fetchRun': '临时下载并运行某个包里的命令，运行前不会审查该包。',
      'risk.container': '操作容器或集群，可能影响正在运行的服务。',
      'risk.systemMove': '移动或替换系统目录里的文件。',
      'risk.configGlobal': '修改全局配置，会影响这台电脑上的所有项目。',
      'risk.write': '会写入或覆盖目标文件，原有内容可能被替换。',
      'risk.edit': '会修改目标文件的内容，原有行可能被替换。',
      'risk.none': '未匹配到已知的危险写法，通常表示这条命令比较常规；仍可确认它涉及的文件或地址。',

      'scope.dangerFull': '本次申请完全访问权限：可读写这台电脑上的任意文件，包括系统目录和其他项目。',
      'scope.workspaceWrite': '本次申请放宽为可写：能在工作区内外创建、修改、删除文件。',
      'scope.readOnly': '本次申请只有读取权限，不会改动文件。',
      'scope.write': '这是一次文件写入操作，改动落在工作区里的文件上。',
      'scope.generic': '这次操作会改动文件或系统状态，所以需要你确认。',

      'hint': '拿不准就先点拒绝——拒绝不会中断对话，之后可以再问助手这条命令做什么、为什么需要这个权限。',
      'foot': '以上由本地规则判断，仅供参考。',
      'foot.model': '由 {model} 分析生成；模型判断不一定完整。',
      'foot.modelShort': '由模型分析生成；模型判断不一定完整。',
      'foot.loading': '正在让模型解释，下面是本地规则的初步判断。',
      'foot.failed': '模型解释暂时不可用，下面是本地规则的判断。',
    };

    const en = {
      'level.high': 'High risk',
      'level.medium': 'Worth a look',
      'level.low': 'Low risk',

      'note.bash': 'The assistant wants to run a shell command',
      'note.write': 'The assistant wants to write a file',
      'note.edit': 'The assistant wants to edit a file',
      'note.generic': 'The assistant wants to use {tool}',

      'risk.rmRoot': 'Recursively removes the root directory, your home directory or a wildcard: can wipe system or personal files.',
      'risk.rmRecursive': 'Recursively deletes files without the trash. There is no undo.',
      'risk.findDelete': 'Bulk-deletes every matched file without asking one by one.',
      'risk.sudo': 'Runs as root (administrator), so the current user account no longer limits what it can change.',
      'risk.pipeShell': 'Downloads a remote script and runs it immediately; you cannot see the script before it runs.',
      'risk.disk': 'Writes directly to a disk or partition; data may be corrupted beyond recovery.',
      'risk.perms': 'Changes file permissions or ownership, which can give other programs access.',
      'risk.gitDestroy': 'Force-pushes or discards local work, which can overwrite remote history or lose uncommitted changes.',
      'risk.secrets': 'May read SSH private keys, tokens or secrets from .env files.',
      'risk.system': 'Changes system-wide settings or login items for the whole machine.',
      'risk.install': 'Installs a package globally, changing the shared environment rather than one project.',
      'risk.network': 'Uses the network: may download content or send local content somewhere.',
      'risk.remote': 'Connects to another host; the command may run on a machine other than this one.',
      'risk.kill': 'Force-kills processes, so running programs may lose unsaved data.',
      'risk.evaluation': 'Runs encoded or assembled code, so its real behaviour is not visible in the text.',
      'risk.fetchRun': 'Downloads and runs a command from a package without reviewing that package first.',
      'risk.container': 'Operates on containers or a cluster and can affect running services.',
      'risk.systemMove': 'Moves or replaces files inside system directories.',
      'risk.configGlobal': 'Changes a global configuration that affects every project on this machine.',
      'risk.write': 'Writes to or overwrites the target file; existing content may be replaced.',
      'risk.edit': 'Changes the contents of the target file; existing lines may be replaced.',
      'risk.none': 'No known dangerous pattern matched, which usually means the command is routine; still worth checking the files or hosts it names.',

      'scope.dangerFull': 'This call asks for full access: it can read and write any file on this computer, including system folders and other projects.',
      'scope.workspaceWrite': 'This call widens access to writing: it can create, change and delete files inside and outside the workspace.',
      'scope.readOnly': 'This call only reads; it does not change files.',
      'scope.write': 'This is a file-write operation; changes land on files in the workspace.',
      'scope.generic': 'This operation changes files or system state, which is why you are asked to confirm.',

      'hint': 'When unsure, reject first — rejecting does not end the conversation, and you can ask the assistant what the command does and why it needs this permission.',
      'foot': 'Produced by local rules as a quick reference only.',
      'foot.model': 'Written by {model}; a model judgment may be incomplete.',
      'foot.modelShort': 'Written by the model; a model judgment may be incomplete.',
      'foot.loading': 'Asking the model now — the local rule summary is shown below.',
      'foot.failed': 'The model explanation is unavailable; the local rule summary is shown below.',
    };

    // --------------------------------------------------------------- rules ---

    const LEVEL = { low: 1, medium: 2, high: 3 };

    /**
     * First `rm` in the command, split into its flags and its first target, so
     * `rm -rf /` can be told apart from `rm -rf ./build`.
     */
    function readRm(command) {
      const match = command.match(/\brm\s+((?:-[a-zA-Z]+\s+)+)?([^\s;&|]*)/);
      if (match === null) return null;
      return { flags: match[1] === undefined ? '' : match[1], target: match[2] === undefined ? '' : match[2] };
    }

    function rmHitsSomethingDangerous(target) {
      return target === '/' || target === '~' || target === '~/' || target === '$HOME' || target === '*' || target === '/*';
    }

    const RULES = [
      {
        id: 'rmRoot',
        severity: 'high',
        test: (cmd) => {
          const rm = readRm(cmd);
          return rm !== null && /[rR]/.test(rm.flags) && rmHitsSomethingDangerous(rm.target);
        },
      },
      {
        id: 'rmRecursive',
        severity: 'high',
        test: (cmd) => {
          const rm = readRm(cmd);
          return rm !== null && /[rR]/.test(rm.flags);
        },
      },
      {
        id: 'findDelete',
        severity: 'high',
        test: (cmd) => /\bfind\b[^\n]*-(?:delete|exec\s+rm)\b/.test(cmd),
      },
      {
        id: 'sudo',
        severity: 'high',
        test: (cmd) => /\bsudo\s+\S/.test(cmd),
      },
      {
        id: 'pipeShell',
        severity: 'high',
        test: (cmd) => /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|node|python3?|perl)\b/.test(cmd),
      },
      {
        id: 'disk',
        severity: 'high',
        test: (cmd) => /(?:\bdd\s+if=|\bmkfs(?:\.\w+)?|\bdiskutil\s+(?:erase|reformat|zeroDisk)|\bnewfs_\w+)|>\s*\/dev\/(?:disk|rdisk)/.test(cmd),
      },
      {
        id: 'gitDestroy',
        severity: 'high',
        test: (cmd) => /\bgit\s+(?:push\s+(?:-f|--force)|reset\s+--hard\b|clean\s+-[a-zA-Z]*[fdx]|checkout\s+(?:--\s+)?\.)/.test(cmd),
      },
      {
        id: 'secrets',
        severity: 'high',
        test: (cmd) => /(?:~\/\.ssh\/|id_rsa|id_ed25519|\.env\b|\.aws\/credentials|\.git-credentials|\.netrc|security\s+(?:find-|dump-keychain|find-generic-password))/.test(cmd),
      },
      {
        id: 'system',
        severity: 'high',
        test: (cmd) => /\b(?:defaults\s+write|launchctl\s+(?:load|unload|bootstrap)|crontab\s+-|systemsetup|nvram\s+-|spctl\s+--master-disable)\b/.test(cmd),
      },
      {
        id: 'systemMove',
        severity: 'high',
        test: (cmd) => /\bmv\s+\S+\s+\/(?:usr|etc|bin|sbin|System|Library|opt|var)\b/.test(cmd),
      },
      {
        id: 'evaluation',
        severity: 'high',
        test: (cmd) => /\beval\s|base64\s+(?:-d|--decode)[^\n|]*\|/.test(cmd),
      },
      {
        id: 'perms',
        severity: 'medium',
        test: (cmd) => /\bchmod\s+(?:-R\s+)?(?:[0-7]{3,4}|[ugoa]*[+-][rwxXst]+)\b|\bchown\s+(?:-R\s+)?\S+\s+\S/.test(cmd),
      },
      {
        id: 'install',
        severity: 'medium',
        test: (cmd) => /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add)\s+(?:-g|--global)\b|\bbrew\s+(?:install|upgrade)\b|\bpip3?\s+install\s+(?:--user|-U)\b/.test(cmd),
      },
      {
        id: 'remote',
        severity: 'medium',
        test: (cmd) => /\b(?:ssh|scp|sftp|rsync)\s+\S/.test(cmd),
      },
      {
        id: 'kill',
        severity: 'medium',
        test: (cmd) => /\b(?:pkill|killall|kill\s+-9)\b/.test(cmd),
      },
      {
        id: 'fetchRun',
        severity: 'medium',
        test: (cmd) => /\b(?:npx|pnpm\s+dlx|bunx|uvx)\b/.test(cmd),
      },
      {
        id: 'container',
        severity: 'medium',
        test: (cmd) => /\b(?:docker|kubectl|helm)\s/.test(cmd),
      },
      {
        id: 'configGlobal',
        severity: 'medium',
        test: (cmd) => /\bgit\s+config\s+--global\b|\bnpm\s+(?:config|set)\s+-?g\b/.test(cmd),
      },
      {
        id: 'network',
        severity: 'low',
        test: (cmd) => /\b(?:curl|wget|nc|ncat|telnet|ssh|scp|sftp|rsync)\s+\S/.test(cmd)
          || /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|ci)\b|\bpip3?\s+install\b/.test(cmd),
      },
    ];

    const SCOPES = {
      'danger-full-access': 'scope.dangerFull',
      'workspace-write': 'scope.workspaceWrite',
      'read-only': 'scope.readOnly',
    };

    const TOOL_NOTES = {
      bash: 'note.bash',
      pwsh: 'note.bash',
      terminal_send: 'note.bash',
      write: 'note.write',
      edit: 'note.edit',
    };

    const COLOR = {
      high: 'var(--dsw-alias-state-error-primary)',
      medium: 'var(--dsw-alias-state-warn-primary)',
      low: 'var(--dsw-alias-label-secondary)',
    };

    // -------------------------------------------------------------- analysis --

    function parseArgs(argsRaw) {
      if (typeof argsRaw !== 'string' || argsRaw === '') return {};
      try {
        const value = JSON.parse(argsRaw);
        return value !== null && typeof value === 'object' ? value : {};
      } catch (error) {
        return {};
      }
    }

    /** Highest severity first, capped, with the redundant network hit dropped. */
    function collectRisks(command) {
      const matched = [];
      for (const rule of RULES) {
        if (matched.some((item) => item.id === rule.id)) continue;
        if (rule.test(command)) matched.push({ id: rule.id, severity: rule.severity });
      }
      const specific = matched.some((item) => item.id === 'pipeShell' || item.id === 'remote');
      const rootRemoval = matched.some((item) => item.id === 'rmRoot');
      const kept = matched.filter((item) => {
        if (specific && item.id === 'network') return false;
        if (rootRemoval && item.id === 'rmRecursive') return false;
        return true;
      });
      kept.sort((a, b) => LEVEL[b.severity] - LEVEL[a.severity]);
      return kept.slice(0, MAX_RISKS).map((item) => ({ key: item.id, severity: item.severity }));
    }

    /**
     * Turns one tool-call node into what the card needs: the text to show, the
     * permission scope requested, and the risk items.
     */
    function buildModel(raw) {
      let name = '';
      let args = {};
      try {
        const parsed = JSON.parse(raw);
        name = typeof parsed.name === 'string' ? parsed.name : '';
        args = parseArgs(parsed.argsRaw);
      } catch (error) {
        /* fall through with unknown tool and empty args */
      }

      const command = typeof args.command === 'string' && args.command !== ''
        ? args.command
        : (typeof args.text === 'string' && args.text !== '' ? args.text : undefined);
      const filePath = typeof args.file_path === 'string' && args.file_path !== ''
        ? args.file_path
        : (typeof args.path === 'string' && args.path !== '' ? args.path : undefined);
      const shown = command !== undefined ? command : filePath;
      if (shown === undefined) return null;

      const description = typeof args.description === 'string' && args.description !== '' ? args.description : undefined;
      const noteKey = TOOL_NOTES[name] !== undefined ? TOOL_NOTES[name] : 'note.generic';

      let risks;
      if (command === undefined) {
        risks = [name === 'write' ? { key: 'write', severity: 'medium' } : { key: 'edit', severity: 'medium' }];
      } else {
        risks = collectRisks(command);
        if (risks.length === 0) risks = [{ key: 'none', severity: 'low' }];
      }

      let severity = 'low';
      for (const risk of risks) {
        if (LEVEL[risk.severity] > LEVEL[severity]) severity = risk.severity;
      }

      const requested = args.sandbox_permissions;
      const scopeKey = typeof requested === 'string' && SCOPES[requested] !== undefined
        ? SCOPES[requested]
        : (command === undefined ? 'scope.write' : 'scope.generic');

      return {
        shown,
        name,
        description,
        noteKey,
        risks,
        severity,
        scopeKey,
      };
    }

    /**
     * Correlates the card with the Tool call it belongs to. The value is the
     * node's identity as a string so hook consumers stay referentially stable
     * across snapshots that did not change it.
     */
    function selectCall(snapshot, callId) {
      if (callId === undefined || snapshot === undefined || snapshot === null) return undefined;
      const nodes = snapshot.nodes;
      if (nodes === undefined || nodes === null) return undefined;
      for (const node of nodes.values()) {
        if (node.kind !== 'tool-call') continue;
        const root = node.data === undefined ? undefined : node.data.root;
        if (root === undefined || root === null) continue;
        if (root.callId !== callId || root.phase !== 'start') continue;
        return JSON.stringify({
          name: typeof root.name === 'string' ? root.name : '',
          argsRaw: typeof root.argsRaw === 'string' ? root.argsRaw : '',
        });
      }
      return undefined;
    }

    // ----------------------------------------------------------------- view ---

    const CSS = `
.dshar-root {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  word-break: normal;
  overflow-wrap: anywhere;
}
.dshar-cmd {
  margin: 0;
  padding: 0;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  max-height: 140px;
  overflow: auto;
}
.dshar-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dshar-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dshar-badge {
  flex: none;
  font-size: 11px;
  line-height: 18px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: color-mix(in srgb, currentColor 12%, transparent);
  font-weight: 500;
  white-space: nowrap;
}
.dshar-note {
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
}
.dshar-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dshar-item {
  display: flex;
  gap: 7px;
  align-items: flex-start;
}
.dshar-dot {
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  margin-top: 7px;
  background: currentColor;
}
.dshar-scope {
  color: var(--dsw-alias-label-secondary);
}
.dshar-foot {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  opacity: 0.75;
}
`;

    const MODEL_SEVERITY = { '高': 'high', '中': 'medium', '低': 'low', high: 'high', medium: 'medium', low: 'low' };

    /** Parse the model's fixed shape: a risk line, then "· " bullets, then an optional "— model" footer. */
    function parseModelText(text) {
      const parsed = { severity: undefined, head: undefined, bullets: [], footer: undefined };
      for (const line of String(text).split('\n').map((entry) => entry.trim()).filter((entry) => entry !== '')) {
        if (parsed.bullets.length > 0 && /^[—–]\s*\S/.test(line) && line.length <= 60) {
          parsed.footer = line.replace(/^[—–]\s*/, '').trim();
          continue;
        }
        const heading = line.match(/^(?:风险|Risk)\s*[：:]\s*(高|中|低|high|medium|low)\s*(?:[—–:：-]\s*)?(.*)$/i);
        if (heading !== null && parsed.severity === undefined) {
          const key = heading[1].toLowerCase();
          parsed.severity = MODEL_SEVERITY[key] ?? MODEL_SEVERITY[heading[1]];
          const rest = heading[2].trim();
          if (rest !== '') parsed.head = rest;
          continue;
        }
        const bullet = line.match(/^(?:[·•]|[-*])\s+(.*)$/);
        if (bullet !== null && parsed.bullets.length < 4) {
          parsed.bullets.push(bullet[1].trim());
          continue;
        }
        if (parsed.head === undefined) parsed.head = line;
        else if (parsed.bullets.length < 4) parsed.bullets.push(line);
      }
      return parsed;
    }

    return {
      inject: ['slots', 'locale', 'remote'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'approval-risk: dictionaries');

        // One answer per tool call: remounting (theme switch, resize) reuses it.
        const answers = new Map();
        // One request in flight per tool call, so a double-invoked effect asks once.
        const inFlight = new Map();

        /** Ask this Session's model, through the Host half, to explain one pending call. */
        async function fetchExplanation(sessionId, callId) {
          const api = typeof ctx.get === 'function' ? ctx.get('remote.commands') : undefined;
          if (api === undefined || typeof api.execute !== 'function') return { status: 'error' };
          const locale = ctx.locale.getSnapshot().active;
          // Remote calls settle as an envelope: { ok: true, value } | { ok: false, error }.
          const outcome = await api.execute(sessionId, `/approval-explain ${callId} ${locale}`, []);
          const execution = outcome !== null && typeof outcome === 'object' && outcome.ok === true ? outcome.value : undefined;
          const result = execution === undefined || execution === null ? undefined : execution.result;
          return result !== undefined && result !== null && result.kind === 'success'
            && typeof result.text === 'string' && result.text.trim() !== ''
            ? { status: 'ok', text: result.text }
            : { status: 'error' };
        }

        /** Reuse a finished answer, join a running request, or start one. */
        function explainOnce(sessionId, callId) {
          const settled = answers.get(callId);
          if (settled !== undefined && settled.status === 'ok') return Promise.resolve(settled);
          const running = inFlight.get(callId);
          if (running !== undefined) return running;
          const request = fetchExplanation(sessionId, callId)
            .catch(() => ({ status: 'error' }))
            .then((entry) => {
              inFlight.delete(callId);
              answers.set(callId, entry);
              return entry;
            });
          inFlight.set(callId, request);
          return request;
        }

        function RiskDetail(props) {
          const t = props.t === undefined ? (key) => key : props.t;
          const raw = props.useChat((snapshot) => selectCall(snapshot, props.callId));
          const model = React.useMemo(() => (raw === undefined ? null : buildModel(raw)), [raw]);
          const callId = props.callId;
          const sessionId = props.sessionId;
          const [remote, setRemote] = React.useState(() => (callId === undefined ? null : answers.get(callId) ?? { status: 'loading' }));

          React.useEffect(() => {
            if (callId === undefined || sessionId === undefined) return undefined;
            let active = true;
            const settle = (entry) => {
              if (active) setRemote(entry);
            };
            void explainOnce(sessionId, callId).then(settle, () => { settle({ status: 'error' }); });
            return () => { active = false; };
          }, [callId, sessionId]);

          if (model === null) return null;

          const explained = remote !== null && remote.status === 'ok' ? parseModelText(remote.text) : null;
          const severity = explained !== null && explained.severity !== undefined ? explained.severity : model.severity;
          const headText = explained !== null && explained.head !== undefined
            ? explained.head
            : (model.description === undefined ? t(model.noteKey, { tool: model.name }) : model.description);
          const footText = explained !== null
            ? (explained.footer === undefined ? t('foot.modelShort') : t('foot.model', { model: explained.footer }))
            : t(remote !== null && remote.status === 'loading' ? 'foot.loading' : (remote !== null && remote.status === 'error' ? 'foot.failed' : 'foot'));

          return h(
            'div',
            { className: 'dshar-root' },
            h('style', { key: 'style' }, CSS),
            h('pre', { key: 'cmd', className: 'dshar-cmd' }, model.shown),
            h(
              'div',
              { key: 'panel', className: 'dshar-panel' },
              h(
                'div',
                { className: 'dshar-head' },
                h('span', { className: 'dshar-badge', style: { color: COLOR[severity] } }, t('level.' + severity)),
                h('span', { className: 'dshar-note' }, headText),
              ),
              explained !== null && explained.bullets.length > 0
                ? h(
                  'ul',
                  { className: 'dshar-list', key: 'model' },
                  explained.bullets.map((bullet, index) => h(
                    'li',
                    { key: 'b' + index, className: 'dshar-item' },
                    h('span', { className: 'dshar-dot', style: { color: COLOR[severity] } }),
                    h('span', null, bullet),
                  )),
                )
                : h(
                  'ul',
                  { className: 'dshar-list', key: 'local' },
                  model.risks.map((risk) =>
                    h(
                      'li',
                      { key: risk.key, className: 'dshar-item' },
                      h('span', { className: 'dshar-dot', style: { color: COLOR[risk.severity] } }),
                      h('span', null, t('risk.' + risk.key)),
                    ),
                  ),
                ),
              h('div', { className: 'dshar-scope' }, t(model.scopeKey)),
              h('div', { className: 'dshar-foot' }, t('hint')),
              h('div', { className: 'dshar-foot' }, footText),
            ),
          );
        }

        ctx.slots.inject(SLOT, () => ctx.slots.register({
          name: SLOT,
          id: 'approval-risk',
          locale: NS,
          priority: -1,
        }, RiskDetail));
      },
    };
  },
});
