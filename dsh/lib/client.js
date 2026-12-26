/**
 * The half that runs in dsh's page: the card under a turn that made a clip, and loopling's settings on the Plugins page.
 * It is written the way dsh's module loader reads a plugin, so that nothing has to be built.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-loopling',
  factory: (require) => {
    const { createElement: h, useEffect, useState } = require('react')
    const kit = (() => {
      try {
        return require('@deepseek-ai/dsh-client-ui-primitives/client')
      } catch {
        return require('@deepseek-ai/dsh-client-ui-primitives') // its name before dsh 0.3
      }
    })()

    const NAME = 'dsh-plugin-loopling'
    /** This plugin's words, its settings and its data on a turn all go by this name. */
    const NS = 'loopling'

    const en = {
      sending: 'No clear answer from loopling yet',
      making: 'The clip is being made',
      made: 'The clip is finished and being saved',
      failed: 'There is no clip',
      cancelled: 'The clip was cancelled',
      waits: 'dsh stopped following this clip. Ask for it here and it is picked up. That costs nothing.',
      late: 'It was too late to cancel this clip. It is saved here and charged once it is finished.',
      unclear: 'Nobody can say yet whether this clip is being made. Ask for it here to find out. One clip is never charged twice.',
      gone: 'This file is no longer in the workspace. Ask for the clip here to save it again. That costs nothing.',
      charged: '{usd} charged',
      free: 'nothing charged',
      seconds: '{seconds} s',
      link: 'Link for anyone, open until {date}',
      key: 'API key',
      keyHint: 'dsh keeps it with its other credentials. It never appears in a conversation.',
      keySaved: 'Saved',
      keyNone: 'Not set',
      none: 'Your loopling account pays for each clip, after you say yes to its price. You can create a key after your first top-up.',
      asking: 'Asking loopling about this key…',
      works: 'This key works. The account has {usd}.',
      empty: 'This key works, but the account is empty. Top up before the first clip.',
      refused: 'loopling does not accept this key. Make another one under Keys and save it here.',
      unknown: 'The key is saved, but could not be checked. {why}',
      keys: 'Keys',
      prices: 'Prices',
      billing: 'Top up',
      site: 'https://loopling.ai/developers/{page}',
      model: 'Default model',
      modelHint: 'A clip is made with this model unless you ask for another one.',
      folder: 'Folder for clips',
      folderHint: 'In the workspace of the conversation a clip is made in.',
      changed: 'Changed',
      reset: 'Reset',
      invalid: 'This cannot be used here.',
      unavailable: 'loopling is switched off. Switch it on to change its settings.',
      readOnly: 'These settings cannot be changed here.',
      saveFailed: 'This was not saved. Try again.',
      save: 'Save',
      saving: 'Saving…',
    }

    const zh = {
      sending: 'loopling 还没有给出明确答复',
      making: '视频正在生成',
      made: '视频已生成，正在保存',
      failed: '没有生成视频',
      cancelled: '视频已取消',
      waits: 'dsh 已不再跟进这段视频。在对话里问一下它，就会接着处理，不会产生费用。',
      late: '这段视频已经无法取消。生成后会保存到这里并扣费。',
      unclear: '目前还不能确定这段视频是否在生成。在对话里问一下它就能知道，同一段视频不会重复扣费。',
      gone: '工作区里已经没有这个文件。在对话里问一下这段视频就会重新保存，不会产生费用。',
      charged: '已扣费 {usd}',
      free: '未扣费',
      seconds: '{seconds} 秒',
      link: '公开链接，{date} 前有效',
      key: 'API 密钥',
      keyHint: '由 dsh 和其他凭据一起保管，不会出现在对话里。',
      keySaved: '已保存',
      keyNone: '未设置',
      none: '每段视频先显示价格，你同意后才从你的 loopling 账户扣费。首次充值后即可创建密钥；充值可用银行卡，在中国也可用支付宝或微信支付。',
      asking: '正在向 loopling 核对密钥…',
      works: '密钥可用，账户余额 {usd}。',
      empty: '密钥可用，但账户没有余额。请先充值，再生成视频。',
      refused: 'loopling 不接受这个密钥。请在“密钥”页面另建一个，再保存到这里。',
      unknown: '密钥已保存，但暂时无法核对。{why}',
      keys: '密钥',
      prices: '价格',
      billing: '充值',
      site: 'https://loopling.ai/developers/{page}?lang=zh',
      model: '默认模型',
      modelHint: '没有指定模型时，用它生成视频。',
      folder: '视频文件夹',
      folderHint: '位于生成视频的那个对话的工作区里。',
      changed: '已修改',
      reset: '还原',
      invalid: '这里不能这样填写。',
      unavailable: 'loopling 已停用，启用后才能修改设置。',
      readOnly: '这些设置不能在这里修改。',
      saveFailed: '没有保存成功，请重试。',
      save: '保存',
      saving: '正在保存…',
    }

    const STYLE = `
.loopling-clips { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 10px; margin-top: 4px; }
.loopling-clip { min-width: 0; overflow: hidden; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-3)); color: var(--dsw-alias-label-primary); }
.loopling-clip video { display: block; width: 100%; max-height: min(440px, 60vh); background: #000; }
.loopling-about { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.loopling-head { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.loopling-time { flex: none; font-weight: 400; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); }
.loopling-about a, .loopling-account a { color: var(--dsw-alias-link); text-decoration: none; }
.loopling-about a:hover, .loopling-account a:hover { text-decoration: underline; }
.loopling-account { display: flex; flex-direction: column; gap: 6px; padding: 0 0 12px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.loopling-account[data-bad] span:first-child { color: var(--dsw-alias-state-error-primary); }
.loopling-account p { display: flex; gap: 16px; margin: 0; }
.loopling-field { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; border-top: 0.5px solid var(--dsw-alias-border-l2); }
.loopling-field label { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.loopling-select { position: relative; display: flex; color: var(--dsw-alias-label-tertiary); }
.loopling-select::after { content: ''; position: absolute; right: 15px; top: 12px; width: 6px; height: 6px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); pointer-events: none; }
.loopling-field select { appearance: none; flex: 1; min-width: 0; height: 34px; padding: 0 34px 0 12px; text-overflow: ellipsis; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); }
.loopling-field select:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.loopling-field p { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }`

    const dollars = (usd) => `$${usd.toFixed(2)}`
    const external = (href, text) => h('a', { key: href, href, target: '_blank', rel: 'noopener noreferrer' }, text)
    const read = async (path, signal) => {
      const response = await fetch(path, { signal, headers: { accept: 'application/json' } })
      return response.ok ? response.json() : { refused: response.status }
    }

    /** The clips each turn's tools gave back, by the ids their results carry. */
    const turnData = {
      kind: NS,
      match: (event) => {
        if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' }
        return event.type === 'tool/result' && Array.isArray(event.data.meta?.loopling) ? { id: String(event.data.turn), role: 'update' } : null
      },
      start: (_context, { event }) => ({ turn: event.data.turn, clips: [] }),
      update: ({ state }, { event }) => ({ ...state, clips: [...new Set([...state.clips, ...event.data.meta.loopling])] }),
      buildLocationData: ({ state }, scope, previous) => {
        if (scope !== 'turn' || !state?.clips.length) return null
        return previous?.value === state.clips ? previous : { kind: 'turn', turn: state.turn, key: NS, value: state.clips }
      },
    }

    /** One clip, looked at again until it is saved or over. */
    function Clip({ id, t }) {
      const [clip, setClip] = useState()
      const [gone, setGone] = useState(false)
      useEffect(() => {
        const left = new AbortController()
        let timer
        const look = async () => {
          const now = await read(`api/loopling/clip?id=${encodeURIComponent(id)}`, left.signal).catch(() => undefined)
          if (left.signal.aborted || now?.refused) return
          if (now) setClip(now)
          if (!['saved', 'failed', 'cancelled'].includes(now?.state)) timer = setTimeout(look, now?.followed ? 2_000 : 10_000)
        }
        void look()
        return () => {
          left.abort()
          clearTimeout(timer)
        }
      }, [id])
      if (!clip) return null
      const charge = clip.charged === undefined ? clip.usd !== undefined && dollars(clip.usd) : clip.charged > 0 ? t('charged', { usd: dollars(clip.charged) }) : t('free')
      const facts = [clip.model, clip.seconds && t('seconds', { seconds: Math.round(clip.seconds) }), clip.resolution, charge].filter(Boolean).join(' · ')
      const note = clip.state === 'sending' ? !clip.followed && t('unclear')
        : clip.state === 'saved' ? gone && t('gone')
          : clip.state === 'failed' ? clip.why
            : clip.state !== 'cancelled' && (clip.followed ? clip.late && t('late') : t('waits'))
      return h('div', { className: 'loopling-clip' },
        clip.state === 'saved' && !gone && h('video', { src: `api/loopling/video?id=${encodeURIComponent(id)}#t=0.001`, controls: true, playsInline: true, preload: 'metadata', 'aria-label': clip.prompt, onError: () => setGone(true) }),
        h('div', { className: 'loopling-about' },
          h('div', { className: 'loopling-head' },
            h('span', null, clip.state === 'saved' ? clip.file : t(clip.state)),
            clip.state === 'making' && h('span', { className: 'loopling-time' }, clip.progress)),
          h('span', null, facts),
          note && h('span', null, note),
          clip.link && clip.state === 'saved' && h('span', null, external(clip.link, t('link', { date: clip.linkEnds.slice(0, 10) })))))
    }

    function Clips({ turn, t }) {
      const clips = turn.data.get(NS)
      return clips?.length ? h('div', { className: 'loopling-clips' }, clips.map((id) => h(Clip, { key: id, id, t }))) : null
    }

    /** What the settings page shows, and what its controls do. */
    function settingsOf(ctx) {
      const scope = ctx.configForms.get(NS)
      let key = { configured: false, writable: true }
      let loopling = { account: undefined, models: [] }
      let asked = 0
      let store
      const ref = () => scope.getSnapshot().value?.apiKeyEnv || 'LOOPLING_API_KEY'
      const form = new kit.SettingsFormModel(scope, [kit.settingsTextField('defaultModel'), kit.settingsTextField('folder')], [{ field: 'key', write: async (text) => {
        // What was said about the key before is not true of a new one.
        loopling = { ...loopling, account: undefined }
        try {
          await ctx.remote.credentials.set(ref(), text.trim())
        } finally {
          await lookAtKey()
        }
        return key.configured
      } }])
      const now = () => ({ ...form.shell(), key: { ...form.field('key'), ...key }, model: form.field('defaultModel'), folder: form.field('folder'), ...loopling })
      const show = () => store.set(now())
      /** What the page says about the key stays there until the new answer has come. */
      async function lookAtKey() {
        const answer = await ctx.remote.credentials.describe([ref()])
        if (!answer.ok) return
        key = { configured: false, writable: true, ...answer.value[ref()] }
        void lookAtAccount()
      }
      async function lookAtAccount() {
        const turn = ++asked
        show()
        const answer = await read('api/loopling/settings').catch(() => undefined)
        if (turn !== asked) return
        if (answer?.models) loopling = { account: answer.account, models: answer.models.length ? answer.models : loopling.models }
        show()
      }
      store = form.bind(now)
      return { store, form, look: lookAtKey, changed: (name) => { if (name === ref()) void lookAtKey() } }
    }

    function Account({ account, configured, t }) {
      const text = !configured ? t('none')
        : !account ? t('asking')
          : account.state === 'works' && !(account.usd > 0) ? t('empty')
            : t(account.state, { usd: dollars(account.usd ?? 0), why: account.why })
      return h('div', { className: 'loopling-account', 'data-bad': account?.state === 'refused' || undefined },
        h('span', { role: 'status' }, text),
        h('p', null, [['keys', 'keys'], ['prices', 'pricing'], ['billing', 'billing']].map(([word, page]) => external(t('site', { page }), t(word)))))
    }

    function Settings({ t, view, useLoopling, look, edit, resetField, save, discard }) {
      const state = useLoopling((snapshot) => snapshot)
      useEffect(() => { void look() }, [look])
      if (view !== 'page') return null
      const disabled = !state.writable || state.saving
      const field = (id, name, label, hint) => ({
        id, label: t(label), hint: t(hint), overriddenLabel: t('changed'), resetLabel: t('reset'), invalidLabel: t('invalid'), disabled,
        onEdit: (text) => edit(name, text), onReset: () => resetField(name),
      })
      const listed = state.models.some((model) => model.id === state.model.text)
      return h(kit.SettingsForm, {
        flushStart: true, state, onSave: save, onDiscard: discard,
        labels: Object.fromEntries(['unavailable', 'readOnly', 'saveFailed', 'save', 'saving'].map((word) => [word, t(word)])),
      },
      h(kit.SettingsSecretField, {
        id: 'loopling-key', label: t('key'), hint: t('keyHint'), text: state.key.text, configured: state.key.configured,
        stateLabel: t(state.key.configured ? 'keySaved' : 'keyNone'), disabled: !state.key.writable || state.saving, onEdit: (text) => edit('key', text),
      }),
      h(Account, { account: state.account, configured: state.key.configured, t }),
      h('div', { className: 'loopling-field' },
        h('label', { htmlFor: 'loopling-model' }, t('model')),
        h('div', { className: 'loopling-select' },
          h('select', { id: 'loopling-model', value: state.model.text, disabled, 'aria-describedby': 'loopling-model-hint', onChange: (event) => edit('defaultModel', event.target.value) },
            !listed && h('option', { value: state.model.text }, state.model.text),
            state.models.map((model) => h('option', { key: model.id, value: model.id }, `${model.name} · ${model.takes.split(';')[0]}`)))),
        h('p', { id: 'loopling-model-hint' }, t('modelHint'))),
      h(kit.SettingsValueField, { ...field('loopling-folder', 'folder', 'folder', 'folderHint'), ...state.folder }))
    }

    function addSettings(ctx) {
      const settings = settingsOf(ctx)
      ctx.effect(() => () => settings.form.dispose(), 'loopling: settings')
      ctx.effect(() => ctx.remote.$on('credentials/reference-updated', settings.changed), 'loopling: the saved key')
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: NAME,
        locale: NS,
        inject: () => ({ hooks: { loopling: settings.store }, look: settings.look, ...settings.form.actions() }),
      }, Settings))
    }

    return {
      name: NAME,
      inject: ['slots', 'locale', 'uiConversation', 'remote', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'loopling: words')
        ctx.effect(() => {
          const style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: STYLE }))
          return () => style.remove()
        }, 'loopling: styles')
        ctx.uiConversation.events.register(turnData)
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({ name: 'conversation.chat.turnTail', id: NAME, locale: NS }, Clips))

        // dsh's credentials have the second name before dsh 0.4. A version has one of the two.
        for (const credentials of ['remote:credentials', 'remote.credentials']) ctx.inject([credentials], addSettings)
      },
    }
  },
})
