<script setup lang="ts">
import type { ProjectPreview } from "~/components/ProjectTooltip.vue";
import { buildProjectGallery, type GalleryFrame } from "~/utils/projectGallery";
import { useSheetEntered } from "~/composables/useProjectSheet";

/**
 * The dossier payload — demo reel or image gallery, then the written record.
 * Presentation-only: whatever shell it sits in (sheet, page) owns the chrome.
 */
const props = defineProps<{ project: ProjectPreview }>();

const hudKey = useHudNav();

/**
 * Fetching, decoding and starting a demo reel is the most expensive thing this
 * component does, and on open it lands squarely in the middle of the sheet's
 * entrance — the single biggest source of dropped frames there. The poster
 * still paints immediately; only playback waits for the panel to settle.
 * Outside a sheet this reads true from the first tick and nothing is deferred.
 */
const sheetEntered = useSheetEntered();

const frames = ref<GalleryFrame[]>([]);
const videoFailed = ref(false);
const needsGesture = ref(false);
const activeIndex = ref(0);
const demoVideo = ref<HTMLVideoElement | null>(null);
const gestureStage = ref<HTMLElement | null>(null);
const { reset: resetVideoZoom } = usePinchZoom(gestureStage, {
  target: ".project-demo-video",
});
const clientReady = ref(false);

const hasVideo = computed(
  () => Boolean(props.project.video) && !videoFailed.value,
);

/**
 * iOS WebKit and desktop Safari advertise WebM in canPlayType, then stall on
 * these VP9+alpha reels. Force the H.264 sibling there (and during SSR).
 * Chromium/Firefox get the restored 1920-wide WebM after mount.
 */
function mustUseMp4Demo() {
  if (typeof navigator === "undefined") return true;
  const ua = navigator.userAgent;
  if (/iP(ad|hone|od)/.test(ua)) return true;
  const safari = /Safari/i.test(ua);
  const otherEngine = /Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android/i.test(
    ua,
  );
  return safari && !otherEngine;
}

const demoSrc = computed(() => {
  const src = props.project.video ?? "";
  if (!src) return "";
  if (!clientReady.value || mustUseMp4Demo()) {
    return src.replace(/\.webm$/i, ".mp4");
  }
  return src;
});
const galleryCount = computed(() => frames.value.length);
const hasGalleryPager = computed(
  () => !hasVideo.value && galleryCount.value > 1,
);
const counter = computed(
  () => `${activeIndex.value + 1}/${galleryCount.value}`,
);

const dossierCopy = computed(() => {
  if (props.project.dossier?.length) return props.project.dossier;
  return props.project.description
    ? [props.project.description]
    : ["No dossier payload on record."];
});

const dossierBeats = computed(() =>
  dossierCopy.value.map((text, index) => ({ index, text })),
);

const links = computed(() => props.project.links ?? []);

function resetForProject() {
  resetVideoZoom?.();
  frames.value = buildProjectGallery(
    props.project.slug,
    props.project.name,
    props.project.image,
  );
  videoFailed.value = false;
  needsGesture.value = false;
  activeIndex.value = 0;
}

resetForProject();

// The sheet keeps this component alive across the pager, so every piece of
// per-project state has to be rebuilt by hand when the slug changes.
watch(() => props.project.slug, resetForProject);

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function goToFrame(index: number) {
  const total = galleryCount.value;
  if (total <= 0) return;
  activeIndex.value = ((index % total) + total) % total;
}

function prevFrame() {
  goToFrame(activeIndex.value - 1);
}

function nextFrame() {
  goToFrame(activeIndex.value + 1);
}

function onFrameError(frame: GalleryFrame) {
  if (frame.isPlaceholder) return;
  frames.value = buildProjectGallery(props.project.slug, props.project.name);
}

function onVideoError() {
  videoFailed.value = true;
}

type WebkitVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
};

async function expandDemo() {
  const el = demoVideo.value as WebkitVideo | null;
  if (!el) return;
  try {
    // Enter reaches this both ways round, so it has to come back out again.
    // The MAX button can only ever expand — it is not painted in fullscreen —
    // but the key is pressed against a reel that is already maximised.
    if (document.fullscreenElement) {
      await document.exitFullscreen?.();
      return;
    }
    if (typeof el.webkitEnterFullscreen === "function") {
      el.webkitEnterFullscreen();
      return;
    }
    if (el.requestFullscreen) {
      await el.requestFullscreen();
    }
  } catch {
    /* Fullscreen can be blocked outside a user gesture. */
  }
}

// Enter means "open what you are looking at": on the board that is the card
// under the focus ring, and in here it is the demo reel. Gated on the sheet
// having settled so a held Enter — the one that opened the dossier, repeating
// — can't carry straight through into a fullscreen nobody asked for.
function onKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter" || !hasVideo.value || !sheetEntered.value) return;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest(
      'a, button, input, textarea, select, [contenteditable="true"]',
    )
  ) {
    return;
  }
  event.preventDefault();
  void expandDemo();
}

function armVideo(el: HTMLVideoElement) {
  el.muted = true;
  el.defaultMuted = true;
  el.playsInline = true;
  el.setAttribute("webkit-playsinline", "true");
}

async function playDemo() {
  const el = demoVideo.value;
  if (!el) return;
  armVideo(el);
  try {
    await el.play();
    needsGesture.value = false;
  } catch {
    needsGesture.value = true;
  }
}

function pauseDemo() {
  demoVideo.value?.pause();
}

function onCanPlay() {
  if (prefersReducedMotion()) return;
  void playDemo();
}

async function startDemoIfReady() {
  await nextTick();
  const el = demoVideo.value;
  if (!el || !hasVideo.value || !sheetEntered.value) return;
  armVideo(el);
  // Playback is script-driven now, so reduced motion has to offer a way in
  // rather than just declining to start: otherwise the reel is a dead poster.
  if (prefersReducedMotion()) {
    needsGesture.value = true;
    return;
  }
  if (el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) el.load();
  void playDemo();
}

watch(hudKey, (key) => {
  if (key === "ArrowLeft") prevFrame();
  if (key === "ArrowRight") nextFrame();
});

watch(() => props.project.slug, startDemoIfReady);
watch(sheetEntered, startDemoIfReady);
watch(demoSrc, startDemoIfReady);

onMounted(() => {
  clientReady.value = true;
  window.addEventListener("keydown", onKeydown);
  startDemoIfReady();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  pauseDemo();
});
</script>

<template>
  <!-- No frame of its own: the sheet panel is the frame, and the media runs
       full-bleed to its edges. -->
  <div class="relative flex flex-col">
    <section
      class="relative flex flex-col border-b border-white/15"
      :aria-roledescription="hasGalleryPager ? 'carousel' : undefined"
      :aria-label="hasVideo ? 'Project demo video' : 'Project image gallery'"
    >
      <div
        ref="gestureStage"
        class="project-gallery-stage relative bg-black"
        :class="
          hasVideo
            ? 'project-gallery-stage--video overflow-hidden'
            : 'project-gallery-stage--images overflow-hidden'
        "
      >
        <!-- No `autoplay`: playback is started from script once the sheet has
             finished its entrance, and the attribute would pull the fetch and
             the first decode back into the middle of it. `preload="auto"`
             would download the whole reel on open; metadata is enough to
             start, and the rest streams on Range requests as it plays. -->
        <video
          v-if="hasVideo"
          ref="demoVideo"
          class="project-demo-video"
          :src="demoSrc"
          :poster="project.image"
          muted
          loop
          playsinline
          :preload="sheetEntered ? 'metadata' : 'none'"
          :aria-label="`${project.name} product demo`"
          @canplay="onCanPlay"
          @playing="needsGesture = false"
          @error="onVideoError"
        />
        <button
          v-if="hasVideo && needsGesture"
          type="button"
          class="project-demo-play"
          aria-label="Play demo"
          @click="playDemo"
        >
          PLAY
        </button>
        <button
          v-if="hasVideo"
          type="button"
          class="project-demo-expand flex"
          aria-label="Maximize video"
          @click="expandDemo"
        >
          <span class="material-symbols-outlined icon-md leading-none"
            >fullscreen</span
          >
          <span>MAX</span>
        </button>
        <div
          v-else
          class="project-gallery-track"
          :style="{ '--active-i': activeIndex }"
        >
          <figure
            v-for="frame in frames"
            :key="`${project.slug}-${frame.index}`"
            class="project-gallery-slide"
          >
            <img
              :src="frame.src"
              :alt="`${project.name} ${frame.label}`"
              draggable="false"
              @error="onFrameError(frame)"
            />
          </figure>
        </div>
        <div
          v-if="!hasVideo"
          class="pointer-events-none absolute inset-0 scanline-overlay opacity-40"
        />
      </div>

      <div
        v-if="hasGalleryPager"
        class="flex shrink-0 items-stretch border-t border-white/20"
      >
        <button
          type="button"
          class="flex min-h-12 min-w-12 items-center justify-center border-r border-white/20 text-lg text-white transition-colors hover:bg-white hover:text-black focus-visible:bg-white focus-visible:text-black focus-visible:outline-none xl:min-h-12 xl:min-w-12"
          aria-label="Previous image"
          @click="prevFrame"
        >
          &lt;
        </button>
        <button
          type="button"
          class="flex min-h-12 min-w-12 items-center justify-center border-r border-white/20 text-lg text-white transition-colors hover:bg-white hover:text-black focus-visible:bg-white focus-visible:text-black focus-visible:outline-none xl:min-h-12 xl:min-w-12"
          aria-label="Next image"
          @click="nextFrame"
        >
          &gt;
        </button>
        <div
          class="flex min-w-0 flex-1 items-center justify-between gap-3 px-3"
        >
          <span
            class="font-mono text-2xs uppercase tracking-[0.28em] text-muted"
          >
            IMAGES
          </span>
          <span
            class="font-mono text-xs tabular-nums tracking-[0.18em] text-white"
            aria-live="polite"
          >
            {{ counter }}
          </span>
        </div>
      </div>
    </section>

    <section
      class="project-dossier-panel relative flex flex-col"
      aria-label="Project dossier"
    >
      <!-- The sheet chrome already carries the project name; this band is
           just the role credit. -->
      <header
        v-if="project.role"
        class="flex shrink-0 items-baseline gap-2 border-b border-white/10 px-4 py-3 font-mono text-2xs uppercase leading-snug tracking-[0.18em] xl:px-6"
      >
        <span class="shrink-0 text-muted">ROLE</span>
        <span class="text-signal">{{ project.role }}</span>
      </header>

      <div class="project-dossier px-4 pt-6 pb-32 xl:px-6 xl:py-6">
        <div class="project-dossier-inner">
          <div class="project-dossier-main">
            <article
              v-for="beat in dossierBeats"
              :key="`${project.slug}-beat-${beat.index}`"
              class="project-dossier-beat flex flex-col gap-4"
            >
              <p
                class="project-dossier-copy text-base leading-relaxed text-prose"
              >
                {{ beat.text }}
              </p>
            </article>
          </div>

          <div class="project-dossier-meta">
            <section
              v-if="project.tasks.length"
              class="project-dossier-beat flex flex-col gap-3"
              aria-label="Tasks"
            >
              <h2 class="hud-label">Tasks</h2>
              <ul class="flex flex-col gap-2" role="list">
                <li
                  v-for="task in project.tasks"
                  :key="task"
                  class="flex items-start gap-2 font-mono text-sm uppercase leading-relaxed tracking-wide text-body"
                >
                  <span class="mt-px text-signal" aria-hidden="true"
                    >&gt;</span
                  >
                  <span>{{ task }}</span>
                </li>
              </ul>
            </section>

            <section
              v-if="project.tech.length"
              class="project-dossier-beat flex flex-col gap-3"
              aria-label="Tech stack"
            >
              <h2 class="hud-label">Tech</h2>
              <ul class="flex flex-wrap gap-2" role="list">
                <li v-for="(item, ti) in project.tech" :key="item">
                  <span
                    class="inline-flex items-center border px-2 py-1 font-mono text-2xs uppercase tracking-[0.14em]"
                    :class="
                      ti === 0
                        ? 'border-signal text-signal'
                        : 'border-rule text-body'
                    "
                  >
                    {{ item }}
                  </span>
                </li>
              </ul>
            </section>

            <!-- Outbound proof the work shipped — listings, write-ups, repos.
                 The dossier copy is plain text, so references live here as
                 links rather than inline. -->
            <section
              v-if="links.length"
              class="project-dossier-beat flex flex-col gap-3"
              aria-label="References"
            >
              <h2 class="hud-label">Links</h2>
              <ul class="flex flex-col gap-2" role="list">
                <li v-for="link in links" :key="link.url">
                  <a
                    :href="link.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="project-dossier-link inline-flex items-start gap-2 font-mono text-sm uppercase leading-relaxed tracking-wide text-body transition-colors hover:text-signal focus-visible:text-signal"
                  >
                    <span class="mt-px text-signal" aria-hidden="true">↗</span>
                    <span>{{ link.label }}</span>
                  </a>
                </li>
              </ul>
            </section>
          </div>
        </div>

        <ProjectScreens
          v-if="project.screens?.length"
          class="project-dossier-screens"
          :screens="project.screens"
          :name="project.name"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.project-dossier-screens {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.project-dossier-panel {
  background-color: var(--color-panel);
  background-image:
    radial-gradient(rgba(255, 255, 255, 0.035) 0.5px, transparent 0.5px),
    linear-gradient(180deg, rgba(255, 255, 255, 0.02), transparent 40%);
  background-size:
    3px 3px,
    100% 100%;
}

/* ~70 characters at the 16px reading size. The sheet body is a query
   container, so a wide panel (full mode) splits the record into prose plus a
   metadata rail instead of leaving half the sheet empty. */
.project-dossier-inner {
  display: flex;
  flex-direction: column;
  max-width: 620px;
}

.project-dossier-main,
.project-dossier-meta {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

@container dossier (min-width: 860px) {
  .project-dossier-inner {
    display: grid;
    max-width: none;
    align-items: start;
    gap: 0 var(--space-12);
    grid-template-columns: minmax(0, 620px) minmax(200px, 1fr);
  }
}

.project-dossier-beat {
  padding-bottom: var(--space-8);
}

/* Underlined so a reference reads as a link before it is hovered — the tasks
   above it use the same mono face and would otherwise be indistinguishable. */
.project-dossier-link span:last-child {
  text-decoration: underline;
  text-decoration-color: var(--color-rule);
  text-underline-offset: 4px;
}

.project-dossier-link:hover span:last-child,
.project-dossier-link:focus-visible span:last-child {
  text-decoration-color: currentColor;
}

/* Media band: full sheet width, height min(native aspect, cap) so the
   written record stays reachable below it.

   Height is set directly rather than `aspect-ratio` + `max-height`. Firefox
   transfers that cap back onto width and the reel sits in a letterboxed
   column; Chrome keeps the used width at 100%. `100cqw` is the dossier
   container (`.project-sheet__body`), which is the same measure as the band. */
.project-gallery-stage--images,
.project-gallery-stage--video {
  /* One finger still scrolls the page; the two-finger pinch is ours. */
  touch-action: pan-y;
  width: 100%;
  min-width: 100%;
}

.project-gallery-stage--images {
  height: min(calc(100cqw * 9 / 16), 52vh, 520px);
}

/* Phones get the reel at its native aspect. */
.project-gallery-stage--video {
  height: min(calc(100cqw * 690 / 960), 52vh, 520px);
}

@media (min-width: 1280px) {
  .project-gallery-stage--images {
    height: min(calc(100cqw * 9 / 16), 62vh, 640px);
  }

  /* Give desktop previews more vertical room before cropping the demo. */
  .project-gallery-stage--video {
    height: min(calc(100cqw * 10 / 16), 62vh, 640px);
  }
}

.project-gallery-track {
  display: flex;
  flex-direction: column;
  height: 100%;
  will-change: transform;
  transform: translateY(calc(var(--active-i, 0) * -100%));
  transition: transform var(--duration-fast, 250ms)
    var(--ease-smooth-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.project-gallery-slide {
  flex: 0 0 100%;
  height: 100%;
  margin: 0;
}

.project-gallery-slide img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
}

.project-demo-video {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 100%;
  min-height: 100%;
  object-fit: cover;
  object-position: center top;
  background: var(--color-panel);
  pointer-events: none;
}

.project-demo-play {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  color: var(--color-body);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 600;
  letter-spacing: 0.18em;
}

.project-demo-video:fullscreen,
.project-demo-video:-webkit-full-screen {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: var(--color-panel);
  pointer-events: auto;
}

.project-demo-expand {
  position: absolute;
  right: 0.5rem;
  bottom: 0.5rem;
  z-index: 2;
  min-height: 44px;
  min-width: 44px;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(0, 0, 0, 0.72);
  padding: 0 var(--space-3);
  color: var(--color-body);
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  font-weight: 600;
  letter-spacing: 0.18em;
  line-height: 1;
}

.project-demo-expand:hover,
.project-demo-expand:focus-visible {
  background: white;
  color: var(--color-canvas);
  outline: none;
}

@media (prefers-reduced-motion: reduce) {
  .project-gallery-track {
    transition: none;
  }
}
</style>
