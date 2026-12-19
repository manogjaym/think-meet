import { useEffect, useRef, useState } from "react"
import type { AnnotationEmoticon } from "../../generated/contracts"
import { designContent } from "../../generated/design-content"
import { Icon } from "../ui"

type Kind = AnnotationEmoticon["kind"]
const labels = {
  star: designContent.emoticonStar, score: designContent.emoticonScore,
  clap: designContent.emoticonClap, medal: designContent.emoticonMedal,
} satisfies Record<Kind, string>
const kinds = Object.keys(labels) as Kind[]
const image = (kind: Kind) => `/design/emoticons/${kind}.png`

export function EmoticonPicker({ onSend }: { onSend: (kind: Kind) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("focusin", outside)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("focusin", outside)
      document.removeEventListener("keydown", escape)
    }
  }, [open])
  return <div className="emoticon-picker" ref={root}>
    <button type="button" ref={trigger} className="emoticon-trigger" aria-label={designContent.emoticon} aria-expanded={open}
      onClick={() => setOpen(value => !value)}>
      <Icon name="smile" /><span>{designContent.emoticon}</span>
    </button>
    {open && <div className="emoticon-options" role="group" aria-label={designContent.emoticon}>
      {kinds.map(kind => <button key={kind} type="button" title={labels[kind]}
        onClick={() => { setOpen(false); trigger.current?.focus(); onSend(kind) }}>
        <img src={image(kind)} alt={labels[kind]} draggable={false} />
      </button>)}
    </div>}
  </div>
}

export function StudentEmoticon({ kind }: { kind: Kind }) {
  if (!kinds.includes(kind)) return null
  return <div className="student-emoticon" role="status">
    <img src={image(kind)} alt={labels[kind]} draggable={false} />
  </div>
}
