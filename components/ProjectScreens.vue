<script setup lang="ts">
import type { ProjectScreen } from "~/components/ProjectTooltip.vue";

/**
 * Mockups under the dossier. Each thumbnail opens a full-size lightbox with
 * its own pager. The lightbox is teleported to <body>: the project sheet is
 * transformed while it animates, which would turn `position: fixed` into
 * "fixed to the sheet".
 */
const props = defineProps<{ screens: ProjectScreen[]; name: string }>();

const openIndex = ref<number | null>(null);
const closeButton = ref<HTMLButtonElement | null>(null);
const thumbs = ref<HTMLButtonElement[]>([]);
const stage = ref<HTMLElement | null>(null);
const { reset: resetZoom } = usePinchZoom(stage, { target: "img" });
let returnFocusTo: HTMLElement | null = null;

const total = computed(() => props.screens.length);
const current = computed(() =>
  openIndex.value === null ? null : props.screens[openIndex.value],
);

function open(index: number, event: MouseEvent) {
  returnFocusTo = event.currentTarget as HTMLElement;
  openIndex.value = index;
}

function close() {
  openIndex.value = null;
}

function step(direction: 1 | -1) {
  if (openIndex.value === null || total.value < 2) return;
  openIndex.value = (openIndex.value + direction + total.value) % total.value;
}

// Capture phase and swallowed: the sheet and the layout both bind Escape and
// the arrows (close the dossier, step the project pager), and neither should
// fire while the lightbox is up.
function onKeydown(event: KeyboardEvent) {
  if (openIndex.value === null) return;
  const key = event.key;
  if (key === "Escape") close();
  else if (key === "ArrowLeft") step(-1);
  else if (key === "ArrowRight") step(1);
  else if (key === "Tab") {
    // Focus stays on the controls inside the dialog.
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        "[data-project-lightbox] button:not([disabled])",
      ),
    ];
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
    event.stopImmediatePropagation();
    return;
  } else return;
  event.preventDefault();
  // Immediate: this listener is registered before the sheet's own capture
  // listener on the same target, and Vue flushes the DOM between the two.
  event.stopImmediatePropagation();
}

watch(openIndex, async (value, previous) => {
  resetZoom();
  if (value !== null && previous === null) {
    await nextTick();
    closeButton.value?.focus();
  } else if (value === null && previous !== null) {
    returnFocusTo?.focus();
  }
});

onMounted(() => window.addEventListener("keydown", onKeydown, true));
onBeforeUnmount(() =>
  window.removeEventListener("keydown", onKeydown, true),
);
</script>

<template>
  <section
    v-if="screens.length"
    class="project-screens flex flex-col gap-3"
    aria-label="Project screens"
  >
    <h2 class="hud-label">Screens</h2>
    <ul class="project-screens__grid" role="list">
      <li v-for="(screen, index) in screens" :key="screen.url">
        <button
          type="button"
          class="project-screens__thumb"
          :aria-label="`Open ${screen.caption || screen.alt} full size`"
          @click="open(index, $event)"
        >
          <span class="project-screens__frame">
            <img
              :src="screen.url"
              :alt="screen.alt"
              :width="screen.width"
              :height="screen.height"
              loading="lazy"
              decoding="async"
              draggable="false"
            />
          </span>
          <span
            v-if="screen.caption"
            class="project-screens__caption font-mono text-2xs uppercase tracking-[0.14em]"
          >
            <span class="text-signal" aria-hidden="true">&gt;</span>
            {{ screen.caption }}
          </span>
        </button>
      </li>
    </ul>
  </section>

  <Teleport to="body">
    <div
      v-if="current"
      class="project-lightbox"
      data-project-lightbox
      role="dialog"
      aria-modal="true"
      :aria-label="`${name} screens`"
      @click.self="close"
    >
      <div class="project-lightbox__bar" @click.self="close">
        <span
          class="font-mono text-2xs uppercase tracking-[0.18em] text-muted"
          aria-live="polite"
        >
          {{ (openIndex ?? 0) + 1 }}/{{ total }}
          <template v-if="current.caption"> · {{ current.caption }}</template>
        </span>
        <div class="flex items-stretch">
          <template v-if="total > 1">
            <button
              type="button"
              class="project-lightbox__btn"
              aria-label="Previous screen"
              @click="step(-1)"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path
                  d="M15 5l-7 7 7 7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                />
              </svg>
            </button>
            <button
              type="button"
              class="project-lightbox__btn"
              aria-label="Next screen"
              @click="step(1)"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                />
              </svg>
            </button>
          </template>
          <button
            ref="closeButton"
            type="button"
            class="project-lightbox__btn"
            aria-label="Close"
            @click="close"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              />
            </svg>
          </button>
        </div>
      </div>
      <div ref="stage" class="project-lightbox__stage" @click.self="close">
        <img
          :key="current.url"
          :src="current.url"
          :alt="current.alt"
          draggable="false"
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.project-screens__grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 30rem) {
  .project-screens__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.project-screens__thumb {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 0.5rem;
  text-align: left;
  cursor: zoom-in;
  color: var(--color-body, inherit);
  -webkit-tap-highlight-color: transparent;
}

.project-screens__frame {
  display: block;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.15);
  transition: border-color 150ms ease-out;
}

/* Light mockups on a dark page: a pure white 10% edge, inset so it reads as
   part of the image rather than a tinted fringe. */
.project-screens__frame img,
.project-lightbox__stage img {
  display: block;
  width: 100%;
  height: auto;
  outline: 1px solid oklch(1 0 0 / 0.1);
  outline-offset: -1px;
}

.project-screens__thumb:focus-visible {
  outline: none;
}
.project-screens__thumb:focus-visible .project-screens__frame {
  border-color: var(--color-signal, #67f57a);
}

@media (hover: hover) {
  .project-screens__thumb:hover .project-screens__frame {
    border-color: var(--color-signal, #67f57a);
  }
}

.project-lightbox {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  flex-direction: column;
  background: rgba(0, 0, 0, 0.94);
  overscroll-behavior: contain;
  touch-action: none;
  animation: lightbox-in 150ms ease-out;
}

.project-lightbox__bar {
  display: flex;
  min-height: 3rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding-left: 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.15);
}

.project-lightbox__btn {
  display: flex;
  width: 3rem;
  height: 3rem;
  align-items: center;
  justify-content: center;
  border-left: 1px solid rgba(255, 255, 255, 0.15);
  color: #fff;
  -webkit-tap-highlight-color: transparent;
}
.project-lightbox__btn:focus-visible {
  outline: none;
  background: #fff;
  color: #000;
}
@media (hover: hover) {
  .project-lightbox__btn:hover {
    background: #fff;
    color: #000;
  }
}

.project-lightbox__stage {
  overflow: hidden;
  touch-action: none;
  display: flex;
  min-height: 0;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.project-lightbox__stage img {
  width: auto;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  -webkit-user-drag: none;
  user-select: none;
}

@keyframes lightbox-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .project-lightbox {
    animation: none;
  }
  .project-screens__frame {
    transition: none;
  }
}
</style>
