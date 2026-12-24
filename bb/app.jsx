/**
 * What a person sees of the plugin in bb: the question before a payment, and a line above the composer while a clip is
 * being made. bb draws the frame around the question, with its title and the plugin's name.
 */
import { definePluginApp, useRealtime, useRealtimeConnectionState, useRpc } from '@get-bb/plugin-sdk/app'
import { useCallback, useEffect, useState } from 'react'

const BUTTON = 'inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md text-xs font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50'
const QUIET = 'border border-input bg-transparent text-foreground hover:bg-state-hover'

function Price({ interaction, submit, cancel }) {
  const rpc = useRpc()
  const [state, setState] = useState('open')
  const { id, price, prompt, facts, notes } = interaction.payload
  // bb locks the form while an answer is on its way, and shows what went wrong with it.
  const no = () => void cancel().catch(() => {})
  const yes = async () => {
    setState('sending')
    // The plugin hears first that the button was pressed here. A yes from anywhere else does not count.
    const heard = await rpc.call('pressedYes', { id }).then(() => true, () => false)
    if (heard) await submit({ yes: true }).catch(() => {})
    setState(heard ? 'open' : 'lost')
  }
  return (
    <div className="space-y-3 text-sm">
      <p className="whitespace-pre-wrap break-words text-foreground">{prompt}</p>
      <p className="text-muted-foreground">{facts}</p>
      {notes && <p className="text-foreground">{notes}</p>}
      {state === 'lost' && <p role="alert" className="text-destructive">Your yes did not reach bb. Try again.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${BUTTON} h-8 bg-foreground px-3 text-background hover:bg-foreground/90`} disabled={state === 'sending'} onClick={() => void yes()}>
          Make it for {price}
        </button>
        <button type="button" className={`${BUTTON} ${QUIET} h-8 px-3`} disabled={state === 'sending'} onClick={no}>
          No
        </button>
      </div>
    </div>
  )
}

/** The clips a conversation waits for, as the plugin's server half knows them. */
function useMaking(threadId) {
  const rpc = useRpc()
  const connection = useRealtimeConnectionState()
  const [clips, setClips] = useState([])
  const look = useCallback(() => void rpc.call('making', { threadId }).then(setClips, () => {}), [rpc, threadId])
  // News is not repeated for a page that was away, so it asks again once it is back.
  useEffect(() => {
    if (connection === 'connected') look()
  }, [connection, look])
  useRealtime('making', (news) => {
    if (news?.threadId === threadId) look()
  })
  return clips
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function Making({ threadId }) {
  const clips = useMaking(threadId)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (!clips.length) return null
  const first = clips.reduce((a, b) => (a.began <= b.began ? a : b))
  return (
    <span className="truncate text-xs text-muted-foreground">
      {clips.length === 1 ? `A clip is being made · ${first.what}` : `${clips.length} clips are being made`}
      {' · '}
      <span className="tabular-nums">{clock(Math.max(0, now - first.began) / 1000)}{first.estimate ? ` / ~${clock(first.estimate)}` : ''}</span>
      {clips.some((clip) => clip.late) && ' · too late to cancel'}
    </span>
  )
}

/** Until a clip's render begins it can be taken back, and then it costs nothing. */
function TakeBack({ threadId }) {
  const rpc = useRpc()
  const [busy, setBusy] = useState(false)
  const open = useMaking(threadId).filter((clip) => !clip.late)
  if (!open.length) return null
  const takeBack = async () => {
    setBusy(true)
    await Promise.allSettled(open.map(({ id }) => rpc.call('takeBack', { id })))
    setBusy(false)
  }
  return (
    <button type="button" className={`${BUTTON} ${QUIET} h-6 px-2`} disabled={busy} onClick={() => void takeBack()}>
      {open.length === 1 ? 'Cancel' : `Cancel ${open.length}`}
    </button>
  )
}

export default definePluginApp((app) => {
  app.slots.pendingInteraction({ id: 'price', component: Price })
  app.slots.experimental_threadContextSegment({
    id: 'making',
    title: 'loopling clips being made',
    group: 'loopling',
    summary: Making,
    action: TakeBack,
    useVisible: ({ threadId }) => useMaking(threadId).length > 0,
  })
})
