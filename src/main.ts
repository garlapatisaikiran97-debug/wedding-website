import './styles/main.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AmbientScore } from './audio/AmbientScore';
import { WEDDING_DATA } from './data/wedding';
import { FramePlayer } from './engine/FramePlayer';
import { computeSkylineClipPath } from './engine/SkylineMask';
import type { PlayerFrameEvent, PlayerProgress } from './engine/types';
import { DialogController } from './ui/DialogController';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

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
  const mobilePipEls = Array.from(document.querySelectorAll<HTMLButtonElement>('.mobile-pip'));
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

  let activeChapter = -1;
  let filmReady = false;

  const updateLoader = (p: PlayerProgress) => {
    loaderLabelEl.textContent = p.label;
    loaderFillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, p.loadedRatio))})`;
    loaderPctEl.textContent = `${Math.round(p.loadedRatio * 100)}%`;
    if (p.ready && !filmReady) {
      filmReady = true;
      loaderEl.classList.add('is-done');
    }
  };

  const syncActiveChapterUI = (current: number) => {
    if (current === activeChapter) return;
    activeChapter = current;
    const meta = WEDDING_DATA.chapters[current];
    chapterNumEl.textContent = meta.number;
    chapterNameEl.textContent = meta.name.toUpperCase();

    for (const list of [pipEls, mobilePipEls]) {
      list.forEach((pip, idx) => {
        if (idx === current) {
          pip.setAttribute('aria-current', 'step');
        } else {
          pip.removeAttribute('aria-current');
        }
      });
    }

    if (staticMode) {
      nextLabelEl.textContent = current === WEDDING_DATA.chapters.length - 1 ? 'BACK TO THE BEGINNING' : 'NEXT CHAPTER';
      nextArrowEl.textContent = current === WEDDING_DATA.chapters.length - 1 ? '↑' : '→';
    } else if (current === WEDDING_DATA.chapters.length - 1) {
      nextLabelEl.textContent = 'BACK TO THE BEGINNING';
      nextArrowEl.textContent = '↑';
    } else {
      nextLabelEl.textContent = 'SCROLL TO UNFOLD';
      nextArrowEl.textContent = '↓';
    }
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
    syncActiveChapterUI(current);

    const fadeSpan = 0.028;
    chapterEls.forEach((el, idx) => {
      const start = chapters[idx].startRatio;
      const end = idx < chapters.length - 1 ? chapters[idx + 1].startRatio : 1.05;

      let opacity = 0;
      if (staticMode) {
        opacity = idx === current ? 1 : 0;
      } else if (idx === 0) {
        opacity = progress < end - fadeSpan ? 1 : 1 - smoothstep(end - fadeSpan, end - 0.004, progress);
      } else if (idx === chapters.length - 1) {
        opacity = smoothstep(start + 0.004, start + fadeSpan, progress);
      } else {
        const fadeIn = smoothstep(start + 0.004, start + fadeSpan, progress);
        const fadeOut = 1 - smoothstep(end - fadeSpan, end - 0.004, progress);
        opacity = Math.min(fadeIn, fadeOut);
      }

      el.style.opacity = opacity.toFixed(3);
      const hidden = opacity < 0.06;
      el.setAttribute('aria-hidden', String(hidden));
      el.inert = hidden;

      // Distinct per-chapter visual choreography (PART 6)
      if (!staticMode && idx > 0) {
        if (idx === 1) {
          // 02 The Blessing: gentle horizontal settle
          const shift = (1 - opacity) * -10;
          el.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0)`;
        } else if (idx === 4) {
          // 05 The Horizon: expansive top-horizon float
          const drop = (1 - opacity) * -12;
          el.style.transform = `translate3d(0, ${drop.toFixed(1)}px, 0)`;
        } else {
          // 03, 04, 06: subtle vertical rise
          const lift = (1 - opacity) * 14;
          el.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0)`;
        }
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
        heroEl.style.transform = `translate3d(0, ${(-depth * 14).toFixed(1)}px, 0) scale(${(1 - depth * 0.04).toFixed(4)})`;
      } else {
        heroEl.style.clipPath = 'none';
        heroEl.style.transform = 'none';
      }
    }
  };

  const player = new FramePlayer({
    canvas,
    manifestUrl: '/frames/manifest.json?v=3',
    skylineUrl: '/frames/hero-skyline.json?v=3',
    posterUrl: '/frames/poster.jpg?v=3',
    staticMode,
    onProgress: updateLoader,
    onFrame: updateChapters,
  });

  let activeTrigger: ScrollTrigger | null = null;

  const getScrollDistance = (): number => {
    if (activeTrigger) {
      return Math.max(1, activeTrigger.end - activeTrigger.start);
    }
    return Math.max(1, journeyEl.offsetHeight - window.innerHeight);
  };

  const goToChapter = (index: number) => {
    const chapters = WEDDING_DATA.chapters;
    const clamped = Math.max(0, Math.min(chapters.length - 1, index));
    const targetProgress = clamped === 0 ? 0 : Math.min(0.995, chapters[clamped].startRatio + chapters[clamped].seekOffsetRatio);

    if (staticMode) {
      player.setProgress(targetProgress, 1);
      updateChapters({
        time: targetProgress * player.totalDuration,
        duration: player.totalDuration,
        progress: targetProgress,
        frameIndex: 0,
        stalled: false,
      });
      return;
    }

    const startY = activeTrigger?.start ?? 0;
    window.scrollTo({
      top: startY + targetProgress * getScrollDistance(),
      behavior: 'smooth',
    });
  };

  for (const list of [pipEls, mobilePipEls]) {
    list.forEach((pip) => {
      pip.addEventListener('click', () => {
        const idx = Number(pip.dataset.goto ?? '0');
        goToChapter(idx);
      });
    });
  }

  nextBtn.addEventListener('click', () => {
    if (activeChapter >= WEDDING_DATA.chapters.length - 1) {
      goToChapter(0);
    } else {
      goToChapter(activeChapter + 1);
    }
  });

  // Single normalized scroll-progress source of truth via GSAP ScrollTrigger
  let mm: gsap.MatchMedia | null = null;
  if (!staticMode) {
    mm = gsap.matchMedia();
    const bindScrollTrigger = (scrubSeconds: number) => {
      const proxy = { progress: 0 };
      let lastP = 0;

      const tween = gsap.to(proxy, {
        progress: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: journeyEl,
          start: 'top top',
          end: 'bottom bottom',
          scrub: scrubSeconds,
          invalidateOnRefresh: true,
        },
        onUpdate: () => {
          const dir: 1 | -1 = proxy.progress >= lastP ? 1 : -1;
          lastP = proxy.progress;
          player.setProgress(proxy.progress, dir);
        },
      });
      activeTrigger = tween.scrollTrigger ?? null;
    };

    mm.add('(min-width: 700px)', () => {
      bindScrollTrigger(0.45);
    });
    mm.add('(max-width: 699px)', () => {
      bindScrollTrigger(0.15);
    });
  }

  // Keyboard chapter navigation
  const onKeyDown = (e: KeyboardEvent) => {
    if (document.body.classList.contains('modal-open')) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Home') {
      e.preventDefault();
      goToChapter(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToChapter(WEDDING_DATA.chapters.length - 1);
    } else if (staticMode && (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ')) {
      e.preventDefault();
      goToChapter(Math.min(WEDDING_DATA.chapters.length - 1, activeChapter + 1));
    } else if (staticMode && (e.key === 'ArrowUp' || e.key === 'PageUp')) {
      e.preventDefault();
      goToChapter(Math.max(0, activeChapter - 1));
    }
  };

  const onResize = () => {
    player.resize();
    ScrollTrigger.refresh();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    mm?.revert();
    ScrollTrigger.getAll().forEach((st) => st.kill());
    ambient.dispose();
    player.dispose();
  });

  void player.init();
}

main();
