import './styles/main.css';
import { AmbientScore } from './audio/AmbientScore';
import { WEDDING_DATA } from './data/wedding';
import { FramePlayer } from './engine/FramePlayer';
import { computeSkylineClipPath } from './engine/SkylineMask';
import type { PlayerFrameEvent, PlayerProgress } from './engine/types';
import { DialogController } from './ui/DialogController';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function main(): void {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = Boolean(
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
  );
  const staticMode = prefersReducedMotion || saveData;

  const journeyEl = document.getElementById('journey') as HTMLElement;
  const stageEl = document.getElementById('journey-stage') as HTMLElement;
  const canvas = document.getElementById('journey-video') as HTMLCanvasElement;
  const loaderEl = document.getElementById('film-loader') as HTMLElement;
  const loaderLabelEl = document.getElementById('film-loader-label') as HTMLElement;
  const loaderFillEl = document.getElementById('film-loader-fill') as HTMLElement;
  const loaderPctEl = document.getElementById('film-loader-pct') as HTMLElement;
  const progressFillEl = document.getElementById('progress-fill') as HTMLElement;
  const mediaStatusEl = document.getElementById('media-status') as HTMLElement;

  const chapterEls = Array.from(document.querySelectorAll<HTMLElement>('.chapter-copy'));
  const heroEl = chapterEls[0];
  const pipEls = Array.from(document.querySelectorAll<HTMLButtonElement>('.chapter-pip'));
  const chapterNumEl = document.getElementById('chapter-number') as HTMLElement;
  const chapterNameEl = document.getElementById('chapter-name') as HTMLElement;
  const nextBtn = document.getElementById('next-chapter') as HTMLButtonElement;
  const nextLabelEl = document.getElementById('next-chapter-label') as HTMLElement;
  const nextArrowEl = document.getElementById('next-chapter-arrow') as HTMLElement;

  const guestParam = new URLSearchParams(window.location.search).get('guest')?.trim().slice(0, 60) || null;
  const guestGreetingEl = document.getElementById('guest-greeting');
  if (guestParam && guestGreetingEl) {
    guestGreetingEl.textContent = `A personal invitation for ${guestParam}`;
    guestGreetingEl.hidden = false;
  }

  const dialogs = new DialogController(prefersReducedMotion, guestParam);
  const ambient = new AmbientScore();
  const soundToggleBtn = document.getElementById('sound-toggle') as HTMLButtonElement | null;

  soundToggleBtn?.addEventListener('click', () => {
    void ambient.toggle().then((isPlaying) => {
      soundToggleBtn.setAttribute('aria-pressed', String(isPlaying));
      soundToggleBtn.textContent = isPlaying ? 'SOUND ON' : 'SOUND OFF';
    });
  });

  document
    .getElementById('open-travel-header')
    ?.addEventListener('click', (e) => dialogs.openTravel(e.currentTarget as HTMLElement));
  document
    .getElementById('open-details-header')
    ?.addEventListener('click', (e) => dialogs.openDetails(e.currentTarget as HTMLElement));
  document
    .getElementById('open-details-closing')
    ?.addEventListener('click', (e) => dialogs.openDetails(e.currentTarget as HTMLElement));
  document
    .getElementById('open-rsvp-hero')
    ?.addEventListener('click', (e) => dialogs.openRsvp(e.currentTarget as HTMLElement));

  if (staticMode) {
    journeyEl.classList.add('is-static');
  }

  let activeChapter = 0;
  let filmReady = false;
  let syncingScroll = false;

  const updateLoader = (p: PlayerProgress) => {
    loaderLabelEl.textContent = p.label;
    loaderFillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, p.loadedRatio))})`;
    loaderPctEl.textContent = `${Math.round(p.loadedRatio * 100)}%`;
    if (p.ready && !filmReady) {
      filmReady = true;
      loaderEl.classList.add('is-done');
    }
  };

  const getScrollDistance = (): number =>
    Math.max(1, journeyEl.offsetHeight - window.innerHeight);

  const syncScrollToProgress = (progress: number) => {
    if (staticMode) return;
    const targetY = progress * getScrollDistance();
    if (Math.abs(window.scrollY - targetY) < 6) return;
    syncingScroll = true;
    window.scrollTo({ top: targetY, behavior: 'auto' });
    requestAnimationFrame(() => {
      syncingScroll = false;
    });
  };

  const updateChapters = (event: PlayerFrameEvent) => {
    const { progress, time, stalled } = event;
    mediaStatusEl.hidden = !stalled;
    progressFillEl.style.transform = `scaleX(${progress})`;

    const chapters = WEDDING_DATA.chapters;
    let current = 0;
    for (let i = chapters.length - 1; i >= 0; i--) {
      if (progress >= chapters[i].startRatio - 0.015) {
        current = i;
        break;
      }
    }

    if (current !== activeChapter) {
      activeChapter = current;
      const meta = chapters[current];
      chapterNumEl.textContent = meta.number;
      chapterNameEl.textContent = meta.name.toUpperCase();

      pipEls.forEach((pip, idx) => {
        if (idx === current) {
          pip.setAttribute('aria-current', 'step');
        } else {
          pip.removeAttribute('aria-current');
        }
      });

      if (staticMode) {
        nextLabelEl.textContent = current === chapters.length - 1 ? 'BACK TO THE BEGINNING' : 'NEXT CHAPTER';
        nextArrowEl.textContent = current === chapters.length - 1 ? '↑' : '→';
      } else if (current === chapters.length - 1) {
        nextLabelEl.textContent = 'BACK TO THE BEGINNING';
        nextArrowEl.textContent = '↑';
      } else {
        nextLabelEl.textContent = 'SCROLL TO UNFOLD';
        nextArrowEl.textContent = '↓';
      }
    }

    const fadeSpan = 0.045;
    chapterEls.forEach((el, idx) => {
      const start = chapters[idx].startRatio;
      const end = idx < chapters.length - 1 ? chapters[idx + 1].startRatio : 1.05;

      let opacity = 0;
      if (staticMode) {
        opacity = idx === current ? 1 : 0;
      } else if (idx === 0) {
        opacity = progress < end - fadeSpan ? 1 : 1 - smoothstep(end - fadeSpan, end, progress);
      } else if (idx === chapters.length - 1) {
        opacity = smoothstep(start - fadeSpan * 0.5, start + fadeSpan * 0.6, progress);
      } else {
        const fadeIn = smoothstep(start - fadeSpan * 0.5, start + fadeSpan * 0.6, progress);
        const fadeOut = 1 - smoothstep(end - fadeSpan, end, progress);
        opacity = Math.min(fadeIn, fadeOut);
      }

      el.style.opacity = opacity.toFixed(3);
      const hidden = opacity < 0.06;
      el.setAttribute('aria-hidden', String(hidden));
      el.inert = hidden;

      if (!staticMode && idx > 0) {
        const lift = (1 - opacity) * 14;
        el.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0)`;
      }
    });

    // Apply temple gopuram skyline occlusion mask on Chapter 01
    if (heroEl) {
      if (!staticMode && progress < 0.20) {
        const clip = computeSkylineClipPath(
          player.skylineData,
          time,
          player.frameWidth,
          player.frameHeight,
          window.innerWidth,
          window.innerHeight,
        );
        heroEl.style.clipPath = clip ?? 'none';
        const depth = Math.min(1, progress / 0.17);
        heroEl.style.transform = `translate3d(0, ${(-depth * 16).toFixed(1)}px, 0) scale(${(1 - depth * 0.05).toFixed(4)})`;
      } else {
        heroEl.style.clipPath = 'none';
        heroEl.style.transform = 'none';
      }
    }
  };

  const player = new FramePlayer({
    canvas,
    manifestUrl: '/frames/manifest.json',
    skylineUrl: '/frames/hero-skyline.json',
    posterUrl: '/frames/poster.jpg',
    staticMode,
    onProgress: updateLoader,
    onFrame: (ev) => {
      updateChapters(ev);
      syncScrollToProgress(ev.progress);
    },
  });

  const goToChapter = (index: number) => {
    const chapters = WEDDING_DATA.chapters;
    const clamped = Math.max(0, Math.min(chapters.length - 1, index));
    const target = chapters[clamped].startRatio + chapters[clamped].seekOffsetRatio;
    player.seekProgress(Math.min(0.995, clamped === 0 ? 0 : target), staticMode);
    if (staticMode) {
      updateChapters({
        time: target * player.totalDuration,
        duration: player.totalDuration,
        progress: clamped === 0 ? 0 : target,
        frameIndex: 0,
        stalled: false,
      });
    }
  };

  pipEls.forEach((pip) => {
    pip.addEventListener('click', () => {
      const idx = Number(pip.dataset.goto ?? '0');
      goToChapter(idx);
    });
  });

  nextBtn.addEventListener('click', () => {
    if (activeChapter >= WEDDING_DATA.chapters.length - 1) {
      goToChapter(0);
    } else {
      goToChapter(activeChapter + 1);
    }
  });

  // Wheel gesture -> smooth forward/reverse intent
  const onWheel = (e: WheelEvent) => {
    if (staticMode || document.body.classList.contains('modal-open')) return;
    if (Math.abs(e.deltaY) < 1) return;
    e.preventDefault();
    const dir: 1 | -1 = e.deltaY > 0 ? 1 : -1;
    const boost = Math.min(2.0, 1 + Math.abs(e.deltaY) / 180);
    player.intent(dir, 650, boost);
  };

  // Touch swipe -> smooth forward/reverse intent (allows 2-finger pinch zoom)
  let touchY: number | null = null;
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      touchY = e.touches[0].clientY;
    } else {
      touchY = null;
    }
  };
  const onTouchMove = (e: TouchEvent) => {
    if (staticMode || document.body.classList.contains('modal-open')) return;
    if (e.touches.length !== 1 || touchY === null) return;
    const dy = touchY - e.touches[0].clientY;
    if (Math.abs(dy) < 4) return;
    e.preventDefault();
    touchY = e.touches[0].clientY;
    const dir: 1 | -1 = dy > 0 ? 1 : -1;
    const boost = Math.min(1.9, 1 + Math.abs(dy) / 36);
    player.intent(dir, 950, boost);
  };
  const onTouchEnd = () => {
    touchY = null;
  };

  // Native scrollbar dragging fallback
  const onScroll = () => {
    if (staticMode || syncingScroll || document.body.classList.contains('modal-open')) return;
    const progress = Math.max(0, Math.min(1, window.scrollY / getScrollDistance()));
    player.seekProgress(progress, false);
  };

  // Keyboard navigation
  const onKeyDown = (e: KeyboardEvent) => {
    if (document.body.classList.contains('modal-open')) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      if (staticMode) {
        goToChapter(Math.min(WEDDING_DATA.chapters.length - 1, activeChapter + 1));
      } else {
        player.intent(1, 700, 1.3);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      if (staticMode) {
        goToChapter(Math.max(0, activeChapter - 1));
      } else {
        player.intent(-1, 700, 1.3);
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToChapter(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToChapter(WEDDING_DATA.chapters.length - 1);
    }
  };

  const onResize = () => player.resize();

  window.addEventListener('wheel', onWheel, { passive: false });
  stageEl.addEventListener('touchstart', onTouchStart, { passive: true });
  stageEl.addEventListener('touchmove', onTouchMove, { passive: false });
  stageEl.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    ambient.dispose();
    player.dispose();
  });

  void player.init();
}

main();
