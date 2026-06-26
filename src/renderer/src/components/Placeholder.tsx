// Placeholder.tsx — temporary view-body stub used until the real view registry
// is wired in Phase 6. Renders a simple "coming soon" card so typecheck passes
// and the shell is visually complete.
interface Props {
  name: string
}

export default function Placeholder({ name }: Props) {
  return (
    <div className="view-head">
      <h1>{name}</h1>
      <p className="muted">view coming soon</p>
    </div>
  )
}
