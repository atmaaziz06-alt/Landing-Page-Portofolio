import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Download,
  Sparkles,
  User,
} from 'lucide-react';
import { profileData as fallbackProfile } from '../data/profile';
import { projects as fallbackProjects } from '../data/projects';
import { usePortfolioData } from '../context/PortfolioDataContext';
import { SkeletonMedia } from './Skeleton';
import ProjectDetailModal from './ProjectDetailModal';
import { GALLERY_STATIONS } from '../data/galleryStations';

const ScrollGallery3D = lazy(() => import('./ScrollGallery3D'));

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export default function Hero() {
  const { profile: dynamicProfile, projects: dynamicProjects } = usePortfolioData();
  const profileData = dynamicProfile || fallbackProfile;

  // Stabilize featured gallery projects by ID + image signature so WebGL never rebuilds unnecessarily
  const rawProjects = dynamicProjects && dynamicProjects.length > 0 ? dynamicProjects : fallbackProjects;
  const projectSignature = rawProjects
    .slice(0, 5)
    .map((p) => `${p.id || ''}:${p.image || ''}:${p.title || ''}`)
    .join('|');

  const galleryProjects = useMemo(() => {
    return rawProjects.slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectSignature]);

  const stationArtworks = useMemo(() => {
    return GALLERY_STATIONS.map((station, idx) => ({
      station,
      project: galleryProjects[idx % Math.max(1, galleryProjects.length)] || fallbackProjects[idx % fallbackProjects.length],
    }));
  }, [galleryProjects]);

  const [selectedProject, setSelectedProject] = useState(null);
  const [activeChapter, setActiveChapter] = useState(0);
  const activeChapterRef = useRef(0);

  // Scroll timeline refs (0 React re-renders per scroll frame!)
  const trackRef = useRef(null);
  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);

  // Direct DOM overlay refs driven smoothly by the WebGL lerp timeline
  const introOverlayRef = useRef(null);
  const introScrimRef = useRef(null);
  const scrollPromptRef = useRef(null);
  const progressBarRef = useRef(null);
  const outroVeilRef = useRef(null);
  const captionRefs = useRef([]);

  // Map native window scroll (desktop wheel + mobile touch scroll) to 0..1 progress scalar
  useEffect(() => {
    const updateScrollTarget = () => {
      const trackEl = trackRef.current;
      if (!trackEl) return;
      const rect = trackEl.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const raw = clamp01(-rect.top / scrollable);
      targetProgressRef.current = raw;
    };

    updateScrollTarget();
    window.addEventListener('scroll', updateScrollTarget, { passive: true });
    window.addEventListener('resize', updateScrollTarget, { passive: true });

    return () => {
      window.removeEventListener('scroll', updateScrollTarget);
      window.removeEventListener('resize', updateScrollTarget);
    };
  }, []);

  // Synchronize timed DOM editorial layers strictly to smoothed WebGL spline progress
  const handleProgressTick = useCallback((p) => {
    // 1. Hero Entrance Atrium Overlay (fades smoothly out between 0.02 and 0.14)
    const introVis = 1 - smoothstep(0.02, 0.14, p);
    if (introOverlayRef.current) {
      introOverlayRef.current.style.opacity = introVis.toFixed(4);
      introOverlayRef.current.style.transform = `translate3d(0, ${((1 - introVis) * -36).toFixed(2)}px, 0)`;
      introOverlayRef.current.style.pointerEvents = introVis > 0.25 ? 'auto' : 'none';
    }
    if (introScrimRef.current) {
      introScrimRef.current.style.opacity = introVis.toFixed(4);
    }

    // 2. Scroll prompt micro-cue near bottom (visible only at very top)
    const promptVis = 1 - smoothstep(0.01, 0.08, p);
    if (scrollPromptRef.current) {
      scrollPromptRef.current.style.opacity = promptVis.toFixed(4);
      scrollPromptRef.current.style.transform = `translate3d(0, ${((1 - promptVis) * 14).toFixed(2)}px, 0)`;
    }

    // 3. Timed Exhibition Artwork Captions (exact per-station fadeIn / hold / fadeOut windows)
    let nextChapter = 0;
    for (let i = 0; i < GALLERY_STATIONS.length; i += 1) {
      const st = GALLERY_STATIONS[i];
      const fadeIn = smoothstep(st.fadeInStart, st.fadeInEnd, p);
      const fadeOut = 1 - smoothstep(st.fadeOutStart, st.fadeOutEnd, p);
      const opacity = clamp01(Math.min(fadeIn, fadeOut));

      if (p >= st.fadeInStart - 0.02) {
        nextChapter = i + 1;
      }

      const el = captionRefs.current[i];
      if (el) {
        const yOffset = (1 - fadeIn) * 26 - (1 - fadeOut) * 18;
        el.style.opacity = opacity.toFixed(4);
        el.style.transform = `translate3d(0, ${yOffset.toFixed(2)}px, 0)`;
        el.style.pointerEvents = opacity > 0.35 ? 'auto' : 'none';
      }
    }

    if (nextChapter !== activeChapterRef.current) {
      activeChapterRef.current = nextChapter;
      setActiveChapter(nextChapter);
    }

    // 4. Timeline progress bar fill
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = `scaleX(${clamp01(p).toFixed(4)})`;
    }

    // 5. Seamless soft cream page-handoff veil at very end (0.96 -> 1.0)
    if (outroVeilRef.current) {
      const outroAlpha = smoothstep(0.955, 1.0, p);
      outroVeilRef.current.style.opacity = outroAlpha.toFixed(4);
    }
  }, []);

  // Scroll smoothly to any exact progress point on the 3D spline timeline
  const scrollToProgress = (progressTarget) => {
    const trackEl = trackRef.current;
    if (!trackEl) return;
    const trackTop = trackEl.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(1, trackEl.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: trackTop + scrollable * clamp01(progressTarget),
      behavior: 'smooth',
    });
  };

  const scrollToWork = (e) => {
    e.preventDefault();
    document.querySelector('#work')?.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToAbout = (e) => {
    e.preventDefault();
    document.querySelector('#about')?.scrollIntoView({ behavior: 'smooth' });
  };

  const skipGallery = () => {
    document.querySelector('#tools')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section
      id="hero"
      ref={trackRef}
      className="relative h-[460vh] md:h-[520vh] bg-[#F2E5DC]"
    >
      {/* Sticky Full-Viewport 3D Architectural Exhibition Stage */}
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {/* Layer 0: Crisp Scroll-Driven 3D Gallery Room (Fixed Spline Camera Contract) */}
        <Suspense fallback={<div className="absolute inset-0 bg-[#F2E5DC]" />}>
          <ScrollGallery3D
            projects={galleryProjects}
            targetProgressRef={targetProgressRef}
            smoothProgressRef={smoothProgressRef}
            onProgressTick={handleProgressTick}
          />
        </Suspense>

        {/* Airy Editorial Scrim at Progress 0 (Fades completely away on scroll) */}
        <div
          ref={introScrimRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] bg-gradient-to-r from-[#F8EEE8]/92 via-[#F8EEE8]/72 to-[#F8EEE8]/25 lg:via-[#F8EEE8]/58 lg:to-transparent"
        />

        {/* Layer 1: Hero Entrance Overlay (Visible at progress 0.00 -> 0.14) */}
        <div
          ref={introOverlayRef}
          className="absolute inset-0 z-10 flex items-center pt-20 pb-20 sm:pt-24 sm:pb-24 will-change-transform"
        >
          <div className="max-w-[1240px] w-full mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              {/* Left Column: Editorial Typography & CTAs */}
              <div className="lg:col-span-7 flex flex-col justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/85 backdrop-blur-md border border-[rgba(23,23,23,0.08)] w-fit mb-5 text-xs font-medium text-[#5F5A57] shadow-xs">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E66F52] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E66F52]"></span>
                  </span>
                  <span>Brand & Digital Product Studio</span>
                </div>

                <h1 className="text-[40px] sm:text-[58px] md:text-[70px] lg:text-[80px] leading-[1.04] font-medium tracking-tight text-[#171717] mb-5">
                  Hi, I'm <br />
                  <span className="text-[#E66F52] font-semibold bg-gradient-to-r from-[#E66F52] via-[#E66F52] to-[#F4B09D] bg-clip-text text-transparent">
                    {profileData.name}.
                  </span>
                </h1>

                <p className="text-lg sm:text-2xl font-medium text-[#171717] mb-2.5">
                  {profileData.role} <br className="hidden sm:inline" />
                  <span className="text-[#5F5A57] font-normal">based in {profileData.location}.</span>
                </p>

                <p className="text-sm sm:text-lg text-[#5F5A57] max-w-[520px] leading-relaxed mb-7 sm:mb-8">
                  {profileData.description}
                </p>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => scrollToProgress(GALLERY_STATIONS[0].peak)}
                    className="pressable-primary inline-flex items-center gap-2 px-6 sm:px-7 py-3 sm:py-3.5 rounded-full bg-[#E66F52] hover:bg-[#D65F42] text-white text-sm sm:text-base font-medium shadow-card hover:shadow-float transition-all duration-300 hover-lift group cursor-pointer"
                  >
                    <span>Explore 3D Gallery</span>
                    <ArrowDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform duration-200" />
                  </button>

                  <a
                    href="#work"
                    onClick={scrollToWork}
                    className="inline-flex items-center gap-2 px-5 sm:px-6 py-3 sm:py-3.5 rounded-full bg-white/85 hover:bg-white text-[#171717] text-sm sm:text-base font-medium border border-[rgba(23,23,23,0.12)] shadow-card transition-all duration-300 hover-lift group"
                  >
                    <span>View my work</span>
                    <ArrowRight className="w-4 h-4 text-[#5F5A57] group-hover:translate-x-1 transition-transform" />
                  </a>

                  <a
                    href="#about"
                    onClick={scrollToAbout}
                    className="hidden sm:inline-flex items-center gap-2 px-5 py-3.5 rounded-full bg-white/75 hover:bg-white text-[#171717] text-sm sm:text-base font-medium border border-[rgba(23,23,23,0.1)] shadow-xs transition-all duration-300 hover-lift group"
                  >
                    <span>About me</span>
                    <User className="w-4 h-4 text-[#5F5A57] group-hover:text-[#171717] transition-colors" />
                  </a>
                </div>
              </div>

              {/* Right Column: Compact Glass Studio Portrait & Availability Card */}
              <div className="lg:col-span-5 hidden sm:flex justify-center lg:justify-end items-center">
                <div className="relative w-[290px] sm:w-[320px] lg:w-[340px] rounded-[30px] glass-card border border-white/85 shadow-subtle p-5 backdrop-blur-xl">
                  {/* Top floating Creative Direction chip */}
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-[rgba(23,23,23,0.08)] shadow-2xs mb-4">
                    <Sparkles className="w-3.5 h-3.5 text-[#E66F52]" />
                    <span className="text-[11px] font-semibold text-[#171717]">Creative Direction</span>
                  </div>

                  {/* Crisp Portrait + Availability Header */}
                  <div className="flex items-center gap-4 mb-4">
                    <div className="relative w-20 h-20 rounded-full overflow-hidden border-[3px] border-white shadow-sm bg-[#F6E7DF] flex-shrink-0">
                      <SkeletonMedia src={profileData.avatarUrl || '/assets/images/user-portrait.png'}>
                        <img
                          src={profileData.avatarUrl || '/assets/images/user-portrait.png'}
                          alt={`Portrait of ${profileData.name}, ${profileData.role}`}
                          className="w-full h-full object-cover scale-105"
                          style={{ objectPosition: 'center 15%' }}
                          loading="eager"
                          width="80"
                          height="80"
                        />
                      </SkeletonMedia>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E66F52] opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E66F52]"></span>
                        </span>
                        <span className="text-[11px] font-semibold text-[#E66F52] uppercase tracking-wide">
                          {profileData.availability.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[#171717] font-medium leading-snug">
                        {profileData.availability.statusText}{' '}
                        <span className="font-semibold">{profileData.availability.period}</span>
                      </p>
                    </div>
                  </div>

                  {/* Download Resume Action */}
                  <a
                    href={profileData.availability.resumeUrl}
                    download={profileData.availability.resumeUrl.split('/').pop()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between w-full px-4 py-2.5 rounded-full bg-white/90 hover:bg-white text-xs font-medium text-[#171717] border border-[rgba(23,23,23,0.08)] shadow-sm hover:shadow transition-all group"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-[#F8EEE8] flex items-center justify-center text-[#5F5A57] group-hover:text-[#E66F52] transition-colors">
                        <Download className="w-3 h-3" />
                      </div>
                      <span>{profileData.availability.resumeLabel}</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#5F5A57] group-hover:translate-x-1 group-hover:text-[#E66F52] transition-all" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Layer 2: Timed Exhibition Artwork Captions (Strict Camera Contract Windows) */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {stationArtworks.map(({ station, project }, idx) => {
            const isRight = station.captionSide === 'right';
            return (
              <div
                key={station.id}
                className={`absolute bottom-20 left-4 right-4 md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:w-[360px] lg:w-[400px] ${
                  isRight
                    ? 'md:left-auto md:right-8 lg:right-14'
                    : 'md:right-auto md:left-8 lg:left-14'
                }`}
              >
                <div
                  ref={(el) => {
                    captionRefs.current[idx] = el;
                  }}
                  style={{ opacity: 0, pointerEvents: 'none' }}
                  className="rounded-[26px] bg-[#FDF7F2]/88 backdrop-blur-xl border border-white/90 shadow-subtle p-5 sm:p-7 will-change-transform"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#E66F52]">
                      Exhibition 0{idx + 1} / 0{GALLERY_STATIONS.length}
                    </span>
                    {project?.category && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white text-[#171717] border border-[rgba(23,23,23,0.08)]">
                        {project.category}
                      </span>
                    )}
                  </div>

                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#171717] mb-1">
                    {project?.title}
                  </h2>
                  <p className="text-xs font-medium text-[#5F5A57] mb-3">
                    {project?.type} {project?.year ? `• ${project.year}` : ''}
                  </p>

                  {project?.description && (
                    <p className="text-xs sm:text-sm text-[#5F5A57] leading-relaxed line-clamp-3 mb-4 sm:mb-5">
                      {project.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-[rgba(23,23,23,0.08)]">
                    <span className="text-[11px] font-medium text-[#5F5A57] truncate">
                      {project?.client || 'Vezta Studio'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedProject(project)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#171717] hover:bg-[#E66F52] text-white text-xs font-medium transition-colors cursor-pointer flex-shrink-0 group"
                    >
                      <span>Inspect Work</span>
                      <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Layer 3: Subtle Scroll Prompt + Interactive Bottom Exhibition Timeline Rail */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 sm:bottom-6 z-30 flex flex-col items-center gap-2.5 px-4">
          <div
            ref={scrollPromptRef}
            className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/80 backdrop-blur-md border border-white/90 text-[11px] font-medium text-[#5F5A57] shadow-2xs will-change-transform"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#E66F52] animate-pulse" />
            <span>Scroll to walk through the 3D gallery</span>
            <ArrowDown className="w-3 h-3 text-[#E66F52] animate-bounce" />
          </div>

          <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 rounded-full bg-[#FDF7F2]/85 backdrop-blur-xl border border-white/90 shadow-card max-w-full">
            {/* Chapter Jump Buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollToProgress(0)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                  activeChapter === 0
                    ? 'bg-[#E66F52] text-white shadow-2xs'
                    : 'text-[#5F5A57] hover:text-[#171717] hover:bg-black/5'
                }`}
              >
                Intro
              </button>
              {GALLERY_STATIONS.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => scrollToProgress(st.peak)}
                  aria-label={`Jump to artwork 0${idx + 1}`}
                  className={`px-2 py-1 rounded-full text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                    activeChapter === idx + 1
                      ? 'bg-[#E66F52] text-white shadow-2xs'
                      : 'text-[#5F5A57] hover:text-[#171717] hover:bg-black/5'
                  }`}
                >
                  0{idx + 1}
                </button>
              ))}
            </div>

            {/* Smooth Progress Hairline */}
            <div className="hidden sm:block w-20 md:w-28 h-1 rounded-full bg-[#171717]/10 overflow-hidden">
              <div
                ref={progressBarRef}
                style={{ transform: 'scaleX(0)' }}
                className="w-full h-full bg-[#E66F52] origin-left will-change-transform"
              />
            </div>

            {/* Quick Skip Button */}
            <button
              type="button"
              onClick={skipGallery}
              className="inline-flex items-center gap-1 pl-2 sm:pl-2.5 border-l border-[rgba(23,23,23,0.1)] text-[11px] font-medium text-[#5F5A57] hover:text-[#E66F52] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Skip</span>
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Layer 4: Smooth Page Handoff Veil at end of 3D timeline */}
        <div
          ref={outroVeilRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 z-[25] bg-gradient-to-t from-[#F8EEE8] via-[#F8EEE8]/75 to-transparent"
        />
      </div>

      {/* Inspect Artwork Deep-Dive Modal */}
      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          onClose={() => setSelectedProject(null)}
        />
      )}
    </section>
  );
}
