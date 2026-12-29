interface StatusAnnouncementProps {
  message: string
}

export function StatusAnnouncement({ message }: StatusAnnouncementProps) {
  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  )
}
