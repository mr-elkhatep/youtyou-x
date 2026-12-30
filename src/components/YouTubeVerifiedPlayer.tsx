import { useEffect, useRef } from 'react';

export type VerifiedPlayerState =
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

interface YTPlayerInstance {
  destroy: () => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
}

interface YTPlayerEvent {
  data: number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    },
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('NO_WINDOW'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YT_API_TIMEOUT'));
    }, 10000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevCallback === 'function') {
        prevCallback();
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YT_API_MISSING'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error('YT_API_ERROR'));
      };
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

interface YouTubeVerifiedPlayerProps {
  youtubeId: string;
  title: string;
  reloadKey?: number;
  onStateChange: (state: VerifiedPlayerState) => void;
  onErrorCode?: (code: number) => void;
}

export function YouTubeVerifiedPlayer({
  youtubeId,
  title,
  reloadKey = 0,
  onStateChange,
  onErrorCode,
}: YouTubeVerifiedPlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  const onErrorCodeRef = useRef(onErrorCode);

  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);

  useEffect(() => {
    onErrorCodeRef.current = onErrorCode;
  }, [onErrorCode]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !youtubeId) return;

    let disposed = false;
    let player: YTPlayerInstance | null = null;
    host.innerHTML = '';
    const mountNode = document.createElement('div');
    mountNode.className = 'w-full h-full';
    host.appendChild(mountNode);

    onStateChangeRef.current('loading');

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (disposed) return;
        player = new YT.Player(mountNode, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            mute: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            controls: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!disposed) {
                onStateChangeRef.current('ready');
              }
            },
            onStateChange: (event: YTPlayerEvent) => {
              if (disposed) return;
              // YouTube PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              if (event.data === 1) {
                onStateChangeRef.current('playing');
              } else if (event.data === 2) {
                onStateChangeRef.current('paused');
              } else if (event.data === 3) {
                onStateChangeRef.current('buffering');
              } else if (event.data === 0) {
                onStateChangeRef.current('ended');
              } else {
                onStateChangeRef.current('ready');
              }
            },
            onError: (event: YTPlayerEvent) => {
              if (disposed) return;
              onErrorCodeRef.current?.(event.data);
              onStateChangeRef.current('error');
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) {
          onStateChangeRef.current('error');
        }
      });

    return () => {
      disposed = true;
      try {
        player?.destroy();
      } catch {
        // Ignore teardown errors
      }
      if (host) {
        host.innerHTML = '';
      }
    };
  }, [youtubeId, reloadKey]);

  return (
    <div
      ref={hostRef}
      aria-label={title}
      className="w-full h-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:block"
    />
  );
}
