<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component, type Ref } from 'vue'
import { CdxButton, CdxIcon, CdxToggleButton } from '@wikimedia/codex'
import { cdxIconClose, cdxIconEdit, cdxIconImageGallery } from '@wikimedia/codex-icons'
import { NAV, type NavContext } from '@/components/viz/navigate/context'
import type { NavEvent } from '@/components/viz/navigate/events'
import { msg } from '@/components/viz/navigate/messages'
import { formatWhen } from '@/components/viz/navigate/time'
import { useDock } from '@/components/viz/navigate/ruler/useDock'
import { useReading } from '@/components/viz/navigate/ruler/useReading'
import { useHorizontalBrowse } from '@/components/viz/navigate/ruler/useHorizontalBrowse'
import PhotoTimeline from '@/components/viz/navigate/ruler/PhotoTimeline.vue'
import { groupYears, gapThreshold, type Year } from './years'

const props = defineProps<{ carousel?: Component }>()
const ctx = inject(NAV) as NavContext & { leadMount: Ref<HTMLElement | null> }
const { nav, authoring, leadMount } = ctx
const events = authoring.events
const years = computed(() => groupYears(events.value))
const threshold = computed(() => gapThreshold(years.value))
const dock = useDock(leadMount)
const { reading, update, set } = useReading({
  body: () => document.querySelector<HTMLElement>('.tn-body'),
  events: () => events.value,
  resolve: nav.resolve,
  startAfter: () => leadMount.value,
})
const browse = useHorizontalBrowse()
const panel = ref<HTMLElement>()
const strip = ref<HTMLElement>()
const handle = ref<HTMLButtonElement>()
const restore = ref<InstanceType<typeof CdxButton>>()
const gallery = ref<InstanceType<typeof PhotoTimeline>>()
const open = ref(false)
const photos = ref(false)
const hidden = ref(false)
const preview = ref<string>()
const active = computed(() => preview.value ?? reading.value.id ?? events.value[0]?.id)
const selected = computed(
  () =>
    years.value.find((group) => group.events.some((e) => e.id === active.value)) ?? years.value[0],
)
const keyboard = ref(false)
const instant = () =>
  keyboard.value ||
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.tnMotion === 'reduce'

// The year row never moves or resizes during a pull. Only the space below it changes.
const closedHeight = 64
const releaseMs = ref<number>()
const extent = computed(() => Math.max(168, Math.min(180, Math.round(dock.viewH.value * 0.22))))
const pull = ref<number>()
const height = computed(() =>
  hidden.value ? 44 : closedHeight + (pull.value ?? (open.value ? extent.value : 0)),
)
const settled = () => !panel.value || Math.abs(panel.value.offsetHeight - height.value) < 1
watch(height, () => {
  if (pull.value === undefined) dock.holdAnchoring(settled)
})
let drag:
  { id: number; start: number; base: number; last: number; time: number; speed: number } | undefined
let suppressClick = false
function begin(e: PointerEvent) {
  if (drag || !e.isPrimary || e.button !== 0) return
  outgoing.value = undefined
  syncYear()
  const base = (panel.value?.getBoundingClientRect().height ?? height.value) - closedHeight
  drag = { id: e.pointerId, start: e.clientY, base, last: e.clientY, time: e.timeStamp, speed: 0 }
  suppressClick = false
  handle.value?.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const delta = e.clientY - drag.start
  if (pull.value === undefined) {
    if (Math.abs(delta) < 5) return
    dock.holdAnchoring(() => pull.value === undefined && settled())
    suppressClick = true
  }
  drag.speed = (e.clientY - drag.last) / Math.max(1, e.timeStamp - drag.time)
  drag.time = e.timeStamp
  drag.last = e.clientY
  const raw = drag.base + delta
  const bounded = Math.max(0, Math.min(extent.value, raw))
  pull.value = bounded + Math.max(-6, Math.min(12, (raw - bounded) * 0.15))
}
function finish(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  if (pull.value !== undefined && e.type === 'pointerup') {
    const flick = e.timeStamp - drag.time < 90 && Math.abs(drag.speed) > 0.35
    open.value = flick ? drag.speed > 0 : pull.value >= extent.value / 2
  }
  if (pull.value !== undefined) {
    const remaining = Math.abs((open.value ? extent.value : 0) - pull.value)
    const velocity = e.timeStamp - drag.time < 90 ? Math.abs(drag.speed) : 0
    releaseMs.value = Math.round(Math.min(220, 95 + remaining / (1.25 + velocity)))
  }
  drag = undefined
  pull.value = undefined
}
function toggle(e: MouseEvent) {
  if (!e.detail || !suppressClick) {
    releaseMs.value = undefined
    open.value = !open.value
  }
  suppressClick = false
}
function togglePhotos() {
  syncYear()
  photos.value = !(open.value && photos.value)
  open.value = true
}
function collapse() {
  open.value = false
  handle.value?.focus({ preventScroll: true })
}
function hide() {
  hidden.value = true
  open.value = false
  nextTick(() => restore.value?.$el.focus({ preventScroll: true }))
}
function show() {
  hidden.value = false
  nextTick(() => {
    follow(true)
    handle.value?.focus({ preventScroll: true })
  })
}

function center(group: Year, smooth: boolean) {
  const el = strip.value
  const button = el?.querySelectorAll('button')[years.value.indexOf(group)]
  if (!el || !button) return
  manualStrip = false
  const rect = button.getBoundingClientRect()
  const offset = rect.left + rect.width / 2 - el.getBoundingClientRect().left - el.clientWidth / 2
  // Adjacent cards can share a year. A subpixel scrollBy can snap to the next year.
  if (props.carousel && Math.abs(offset) < 1) return
  el.scrollBy({
    left: offset,
    behavior: smooth && !instant() ? 'smooth' : 'instant',
  })
}
function follow(manual = false) {
  if (!selected.value || hidden.value) return
  if (manual || !browse.browsing()) center(selected.value, !manual)
  if (active.value) gallery.value?.reveal(active.value, !manual && !instant(), !manual)
}
watch(
  () => reading.value.id,
  () => {
    preview.value = undefined
    nextTick(() => follow())
  },
)
// A swipe previews a date without moving the article. Programmatic centering
// never feeds back into the other strip.
let manualStrip = false
function stripInput(e: TouchEvent | WheelEvent) {
  if ('deltaX' in e) browse.onWheel(e)
  else browse.onTouchMove(e)
  if (browse.browsing()) manualStrip = true
}
function syncYear() {
  const el = strip.value
  if (!el || !manualStrip || pull.value !== undefined) return
  const rect = el.getBoundingClientRect()
  const first = el.firstElementChild?.getBoundingClientRect()
  if (!first?.width) return
  const mid = rect.left + rect.width / 2
  const index = Math.floor(Math.abs(mid - first.left - first.width / 2) / first.width + 0.5)
  const group = years.value[index]
  if (!group || group === selected.value) return
  preview.value = group.events[0].id
  gallery.value?.reveal(preview.value, false)
}
function previewEvent(id: string) {
  if (props.carousel && !open.value) return
  preview.value = id
  center(selected.value, !instant())
}
// Keep the outgoing card still while the year strip returns to the article.
const outgoing = ref<string>()
watch(open, (expanded) => {
  if (expanded) {
    outgoing.value = undefined
    syncYear()
  } else {
    // Browsing is temporary in the carousel. A deliberate jump owns its destination.
    if (props.carousel && !picking) {
      outgoing.value = active.value
      manualStrip = false
      preview.value = undefined
      if (selected.value) center(selected.value, true)
    }
    nextTick(resetGalleryAfterClose)
  }
})
async function resetGalleryAfterClose() {
  const panelEl = panel.value
  if (!panelEl) return
  await Promise.allSettled(panelEl.getAnimations().map((a) => a.finished))
  if (!open.value && pull.value === undefined) {
    photos.value = false
    outgoing.value = undefined
  }
}
watch(photos, (enabled) => {
  if (enabled) nextTick(() => gallery.value?.reveal(active.value, false))
})
const extraDate = computed(() =>
  selected.value?.events
    .map((e) => formatWhen(e.date, ctx.era))
    .filter((v, i, all) => v !== selected.value.label && all.indexOf(v) === i)
    .join(' · '),
)
const passages = ref<HTMLElement>()
watch(
  selected,
  (to, from) => {
    if (!open.value || !from || !to || instant() || pull.value !== undefined) return
    const dx = years.value.indexOf(to) > years.value.indexOf(from) ? 8 : -8
    passages.value?.animate(
      [
        { opacity: 0.45, transform: `translateX(${dx}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 160, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    )
  },
  { flush: 'post' },
)
function choose(group: Year) {
  manualStrip = false
  if (!open.value && group.events.length === 1) return jump(group.events[0])
  if (group !== selected.value) preview.value = group.events[0].id
  open.value = true
  nextTick(() => gallery.value?.reveal(active.value, !instant()))
}
function arrow(e: KeyboardEvent, i: number) {
  const el = strip.value
  if (!el || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  e.preventDefault()
  const forward = (e.key === 'ArrowRight') !== (getComputedStyle(el).direction === 'rtl')
  const last = years.value.length - 1
  const j =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? last
        : Math.max(0, Math.min(last, i + (forward ? 1 : -1)))
  el.querySelectorAll('button')[j]?.focus({ preventScroll: true })
  center(years.value[j], false)
}
let picking = false
let target: string | undefined
async function jump(event: NavEvent) {
  if (!nav.resolve(event)) return nav.announce(msg.trMissing)
  picking = true
  open.value = false
  await nextTick()
  if (!settled())
    await Promise.allSettled(panel.value?.getAnimations().map((a) => a.finished) ?? [])
  picking = false
  if (!panel.value?.isConnected) return
  preview.value = undefined
  target = event.id
  await nav.jump(event, { travel: keyboard.value ? 'instant' : 'nearby' })
}
watch(nav.jumping, (jumping) => {
  if (jumping || !target) return
  dock.check()
  set(target)
  target = undefined
  nextTick(() => follow(true))
})
let frame = 0
function measure() {
  frame = 0
  dock.check()
  if (nav.jumping.value || target) return
  const top = dock.stuck.value
    ? (panel.value?.getBoundingClientRect().bottom ?? 0)
    : dock.header.value
  update(top + (dock.viewH.value - closedHeight - dock.header.value) / 3)
}
function scroll() {
  if (!frame && !nav.jumping.value) frame = requestAnimationFrame(measure)
}
function resize() {
  scroll()
  nextTick(() => follow(true))
}
watch(
  panel,
  (el) => {
    if (el) resize()
  },
  { flush: 'post' },
)
onMounted(() => {
  window.addEventListener('scroll', scroll, { passive: true })
  window.addEventListener('resize', resize)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('scroll', scroll)
  window.removeEventListener('resize', resize)
})
</script>

<template>
  <Teleport
    v-if="leadMount && years.length"
    :to="leadMount"
  >
    <section
      ref="panel"
      class="dates"
      :class="{ pulling: pull !== undefined, instant: instant(), expanded: open }"
      :style="{
        height: height + 'px',
        '--extent': extent + 'px',
        '--lift': Math.max(0, Math.min(1, (height - closedHeight) / extent)) * 10 + 'px',
        transitionDuration:
          releaseMs && pull === undefined && !instant() ? releaseMs + 'ms' : undefined,
      }"
      aria-label="Timeline"
      @keydown.capture="keyboard = true"
      @pointerdown.capture="keyboard = false"
      @keydown.esc="collapse"
    >
      <CdxButton
        v-if="hidden"
        ref="restore"
        weight="quiet"
        class="restore"
        @click="show"
      >
        {{ msg.trShowTimeline }}
      </CdxButton>
      <template v-else>
        <div class="date-row">
          <div
            ref="strip"
            class="date-strip"
            @touchstart.passive="browse.onTouchStart"
            @touchmove.passive="stripInput"
            @touchend.passive="browse.onTouchEnd"
            @touchcancel.passive="browse.onTouchEnd"
            @pointerdown="browse.onPointerDown"
            @wheel.passive="stripInput"
            @scroll.passive="syncYear"
          >
            <button
              v-for="(year, i) in years"
              :key="year.label"
              type="button"
              class="year"
              :class="{ current: year === selected }"
              :aria-current="year.events.some((e) => e.id === reading.id) ? 'location' : undefined"
              :aria-label="
                [
                  year.label,
                  year.gap >= threshold && year.gap + ' years since previous event',
                  ...year.events.map((e) => e.label),
                ]
                  .filter(Boolean)
                  .join(', ')
              "
              :title="year.events.map((e) => e.label).join(' · ')"
              @click="choose(year)"
              @keydown="arrow($event, i)"
            >
              <span
                v-if="i"
                class="connector"
                aria-hidden="true"
              >
                <span
                  v-if="year.gap >= threshold"
                  class="gap"
                />
              </span>
              <span class="year-label">{{ year.label }}</span>
            </button>
          </div>
          <CdxToggleButton
            quiet
            :model-value="open && photos"
            :aria-label="msg.trPhotos"
            :title="msg.trPhotos"
            @update:model-value="togglePhotos"
          >
            <CdxIcon :icon="cdxIconImageGallery" />
          </CdxToggleButton>
          <CdxButton
            weight="quiet"
            :aria-label="msg.trHideTimeline"
            :title="msg.trHideTimeline"
            @click="hide"
          >
            <CdxIcon :icon="cdxIconClose" />
          </CdxButton>
        </div>

        <div
          class="details"
          :inert="!open"
          :style="{
            opacity:
              pull === undefined ? Number(open) : Math.max(0, Math.min(1, pull / (extent * 0.65))),
          }"
        >
          <PhotoTimeline
            v-if="photos"
            ref="gallery"
            :events="events"
            :reading-id="outgoing ?? active"
            :era="ctx.era"
            :birth-year="ctx.article.subject.birth?.y ?? null"
            :height="extent - 28"
            sync-browse
            short
            @browse="previewEvent"
            @pick="(id) => jump(events.find((e) => e.id === id)!)"
          />
          <component
            :is="carousel"
            v-else-if="carousel"
            :years="years"
            :active="outgoing ?? active"
            :open="open"
            :instant="instant() || pull !== undefined"
            :era="ctx.era"
            @browse="previewEvent"
            @pick="jump"
          />
          <div
            v-else
            ref="passages"
            :key="selected?.label"
            class="passages"
          >
            <button
              v-for="event in selected?.events"
              :key="event.id"
              type="button"
              class="passage"
              :aria-label="'Read ' + event.label"
              @click="jump(event)"
            >
              <img
                v-if="event.image"
                :src="event.image.src"
                :alt="event.image.caption"
                :title="event.image.caption"
              >
              <span class="copy">
                <strong>{{ event.label }}</strong>
                <span class="excerpt">{{ event.sourceText }}</span>
              </span>
            </button>
          </div>
          <div class="meta">
            <span>{{ photos || carousel ? '' : extraDate }}</span>
            <CdxButton
              weight="quiet"
              :aria-label="msg.trEditTimeline"
              :title="msg.trEditTimeline"
              class="edit"
              @click="authoring.startEdit()"
            >
              <CdxIcon :icon="cdxIconEdit" />
            </CdxButton>
          </div>
        </div>

        <button
          ref="handle"
          type="button"
          class="handle"
          :aria-label="open ? msg.trCloseTimeline : msg.trOpenTimeline"
          :aria-expanded="open"
          :title="open ? msg.trCloseTimeline : msg.trOpenTimeline"
          @pointerdown="begin"
          @pointermove="move"
          @pointerup="finish"
          @pointercancel="finish"
          @lostpointercapture="finish"
          @click="toggle"
          @keydown.down.prevent="open = true"
          @keydown.up.prevent="open = false"
        />
      </template>
    </section>
  </Teleport>
</template>

<style scoped>
.dates {
  --tr-ease: cubic-bezier(0.23, 1, 0.32, 1);
  position: relative;
  box-sizing: border-box;
  overflow: hidden;
  color: var(--color-base);
  background: var(--background-color-base);
  border-block: var(--border-width-base) solid var(--border-color-subtle);
  font-family: var(--font-family-base);
  transition: height 160ms var(--tr-ease);
}
.dates.expanded {
  transition-duration: 220ms;
}
.date-row {
  display: flex;
  align-items: center;
  height: 44px;
  gap: 2px;
  color: var(--color-subtle);
}
.date-row :deep(.cdx-button),
.restore {
  flex: none;
  min-height: 44px;
  min-width: 44px;
}
.restore {
  width: 100%;
}
.date-strip {
  display: flex;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
  container-type: inline-size;
  mask-image: linear-gradient(
    to right,
    transparent,
    black 20px,
    black calc(100% - 20px),
    transparent
  );
}
.date-strip::-webkit-scrollbar {
  display: none;
}
.year,
.passage,
.handle {
  appearance: none;
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.year {
  position: relative;
  flex: 0 0 calc(100% / 3);
  height: 44px;
  font-size: var(--font-size-medium);
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  scroll-snap-align: center;
  user-select: none;
}
@container (min-width: 390px) {
  .year {
    flex-basis: 20%;
  }
}
@container (min-width: 620px) {
  .year {
    flex-basis: calc(100% / 7);
  }
}
@container (min-width: 850px) {
  .year {
    flex-basis: calc(100% / 9);
  }
}
.date-row :deep(.cdx-button:not([aria-pressed='true']) .cdx-icon) {
  color: var(--color-subtle);
}
.year-label {
  display: inline-block;
  transition: transform 110ms var(--tr-ease);
}
.year:active .year-label {
  transform: scale(0.97);
  color: var(--color-progressive);
}
.year.current {
  color: var(--color-progressive);
  font-weight: var(--font-weight-bold);
}
.connector {
  position: absolute;
  inset-inline-start: calc(24px - 50%);
  width: calc(100% - 48px);
  inset-block-start: 50%;
  display: flex;
  align-items: center;
  height: 0;
  color: var(--color-subtle);
  pointer-events: none;
}
.connector::before,
.connector::after {
  content: '';
  flex: 1;
  border-block-start: var(--border-width-base) solid var(--border-color-base);
}
.gap {
  width: 3px;
  height: 3px;
  margin-inline: 8px;
  border-radius: 50%;
  background: currentColor;
  box-shadow:
    -5px 0 currentColor,
    5px 0 currentColor;
}
.details :deep(.pt) {
  flex: none;
}
.details :deep(.pt__card:first-child) {
  margin-inline-start: max(0px, (100% - var(--pt-card-w)) / 2);
}
.details :deep(.pt__card:last-child) {
  margin-inline-end: max(0px, (100% - var(--pt-card-w)) / 2);
}
.details {
  position: absolute;
  inset: 44px 0 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: opacity 100ms linear;
}
.expanded .details {
  transition-duration: 150ms;
}
.passages {
  flex: none;
  height: calc(var(--extent) - 28px);
  scrollbar-width: thin;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.passage {
  flex: 1 0 58px;
  min-height: 0;
  display: flex;
  align-items: center;
  gap: var(--spacing-75);
  text-align: start;
  padding: var(--spacing-25) var(--spacing-50);
  box-sizing: border-box;
}
.passage + .passage {
  border-top: 1px solid var(--border-color-subtle);
}
.passage img {
  flex: none;
  height: min(100%, 96px);
  aspect-ratio: 1;
  border-radius: var(--border-radius-base);
  object-fit: cover;
}
.copy {
  min-width: 0;
}
.copy strong,
.excerpt {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}
.copy strong {
  color: var(--color-progressive);
  font-size: var(--font-size-medium);
  line-height: 22px;
}
.excerpt {
  font-size: var(--font-size-small);
  line-height: 20px;
}
.passage:only-child .copy strong {
  -webkit-line-clamp: 2;
}
.passage:only-child .excerpt {
  -webkit-line-clamp: 4;
}
.meta {
  flex: 0 0 46px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: var(--spacing-50);
  font-size: var(--font-size-small);
  color: var(--color-subtle);
}
.meta .edit {
  min-width: 44px;
  color: var(--color-subtle);
  min-height: 44px;
}
.meta span {
  max-width: calc(50% - 45px);
  line-height: 16px;
}
.handle {
  position: absolute;
  bottom: 0;
  inset-inline-start: calc(50% - 60px);
  width: 120px;
  height: 30px;
  display: grid;
  place-items: center;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.expanded .handle {
  height: 44px;
}
.handle::after {
  content: '';
  display: block;
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background-color: var(--color-placeholder);
  position: absolute;
  bottom: 10px;
  transform: translateY(calc(-1 * var(--lift)));
}
.dates:not(.pulling, .instant) .handle::after {
  transition: transform 160ms var(--tr-ease);
}
.handle:active {
  cursor: grabbing;
}
.handle:active::after {
  background-color: var(--color-progressive);
}
@media (hover: hover) and (pointer: fine) {
  .handle:hover::after {
    background-color: var(--color-base);
  }
  .year:hover,
  .passage:hover strong {
    text-decoration: underline;
  }
}
.dates button:focus-visible {
  outline: 2px solid var(--outline-color-progressive--focus);
  outline-offset: -2px;
}
.dates.pulling,
.pulling .details,
.dates.instant,
.instant .details {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .dates,
  .year-label,
  .details {
    transition: none;
  }
}
</style>
