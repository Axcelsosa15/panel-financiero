/** Guided empty panel — one job, one CTA. */
export default function EmptyState({ title, body, actionHref, actionLabel }) {
  return (
    <div className="empty-state" role="status">
      <p className="empty-state-title">{title}</p>
      {body ? <p className="empty-state-body">{body}</p> : null}
      {actionHref && actionLabel ? (
        <a className="button" href={actionHref}>{actionLabel}</a>
      ) : null}
    </div>
  );
}
