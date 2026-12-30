import { useState } from 'react';
import { Play, ThumbsUp, UserPlus } from 'lucide-react';
import type { CampaignType } from '../types';

interface MediaThumbnailProps {
  youtubeId: string;
  title: string;
  type: CampaignType;
  accentFrom?: string;
  accentTo?: string;
  className?: string;
}

export function MediaThumbnail({
  youtubeId,
  title,
  type,
  accentFrom = '#0E0E11',
  accentTo = '#450A0A',
  className = '',
}: MediaThumbnailProps) {
  const [failed, setFailed] = useState(false);

  const Icon = type === 'views' ? Play : type === 'likes' ? ThumbsUp : UserPlus;

  if (!youtubeId || failed) {
    return (
      <div
        className={`relative w-full aspect-video flex flex-col items-center justify-center p-5 text-center text-white overflow-hidden ${className}`}
        style={{
          backgroundImage: `linear-gradient(135deg, ${accentFrom}, ${accentTo})`,
        }}
      >
        <div className="w-11 h-11 rounded-lg bg-white/12 flex items-center justify-center mb-3">
          <Icon className="w-5 h-5 text-white" />
        </div>
        <p className="text-sm font-bold leading-snug line-clamp-2 max-w-[85%] text-white/95">
          {title}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full aspect-video bg-[#09090B] overflow-hidden ${className}`}
    >
      <img
        src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`}
        alt={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent pointer-events-none" />
    </div>
  );
}
