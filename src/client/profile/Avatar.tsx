/** Стабильный цвет по имени — для кружка с буквой. */
export function avatarColor(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) % 360
  return `hsl(${h} 55% 45%)`
}

export function Avatar({ name, src, size = 32 }: { name: string; src?: string | undefined; size?: number }) {
  const style = { width: size, height: size }
  if (src) return <img className="avatar" src={src} alt="" style={style} />
  const letter = [...name.trim()][0]?.toUpperCase() ?? '?'
  return (
    <span className="avatar letter" aria-hidden="true" style={{ ...style, background: avatarColor(name), fontSize: size * 0.45 }}>
      {letter}
    </span>
  )
}
