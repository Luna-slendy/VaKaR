import { useEffect, useState } from 'react';
import { fetchUserAvatar } from '../services/apiClient';

function getInitials(name = '') {
  return name.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U';
}

export default function Avatar({
  name,
  src,
  participants,
  refreshKey = 0,
  size = 'md',
  online = false,
  color = 'navy'
}) {
  const [imageUrl, setImageUrl] = useState('');

  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;

    setImageUrl('');

    if (!src) return undefined;

    const userId = src.match(/^\/api\/users\/(\d+)\/avatar$/)?.[1];

    if (!userId) {
      setImageUrl(src);
      return undefined;
    }

    fetchUserAvatar(userId)
      .then((url) => {
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }

        objectUrl = url;
        setImageUrl(url || '');
      })
      .catch((error) => {
        console.error('Could not load avatar:', error);
      });

    return () => {
      cancelled = true;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, refreshKey]);

  if (participants?.length > 2) {
    const visibleParticipants = participants.length > 4
      ? participants.slice(0, 3)
      : participants.slice(0, 4);

    const hiddenCount = participants.length - visibleParticipants.length;

    return (
      <span className={`avatar avatar-group avatar-${size} avatar-${color}`}>
        {visibleParticipants.map((participant) => (
          <Avatar
            key={participant.id}
            name={`${participant.firstName} ${participant.lastName}`}
            src={participant.avatar}
            refreshKey={refreshKey}
            size="xs"
          />
        ))}

        {hiddenCount > 0 && (
          <span className="avatar-group-overflow">
            +{hiddenCount + 1}
          </span>
        )}

        {online && <i className="online-dot" />}
      </span>
    );
  }

  return (
    <span className={`avatar avatar-${size} avatar-${color}`}>
      {imageUrl ? (
        <img src={imageUrl} alt={`${name} profile`} />
      ) : (
        <span>{getInitials(name)}</span>
      )}

      {online && <i className="online-dot" />}
    </span>
  );
}
