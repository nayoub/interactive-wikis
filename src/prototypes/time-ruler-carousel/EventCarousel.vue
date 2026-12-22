<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { NavEvent } from '@/components/viz/navigate/events'
import { formatWhen } from '@/components/viz/navigate/time'
import type { Year } from '../time-ruler-dates/years'

const props = defineProps<{
  years: Year[]
  active: string
  open: boolean
  instant: boolean
  era: boolean
}>()
const emit = defineEmits<{ browse: [id: string]; pick: [event: NavEvent] }>()
const events = computed(() => props.years.flatMap((year) => year.events))
const captions = computed(() =>
  props.years.flatMap(({ events }) =>
    events.map((event, i) => {
      const date = formatWhen(event.date, props.era)
      return events.length > 1 ? `${date} · ${i + 1} of ${events.length}` : date
    }),
  ),
)
const index = computed(() => events.value.findIndex((e) => e.id === props.active))
const track = ref<HTMLElement>()
let swiping = false

function center(smooth: boolean) {
  const el = track.value
  const card = el?.children[index.value]
  if (!el || !card) return
  const rect = card.getBoundingClientRect()
  swiping = false
  // A fractional scrollBy can snap a full card past an already centered target.
  el.scrollTo({
    left:
      el.scrollLeft +
      rect.left +
      rect.width / 2 -
      el.getBoundingClientRect().left -
      el.clientWidth / 2,
    behavior: smooth && !props.instant ? 'smooth' : 'instant',
  })
}

// Native snapping owns movement during a swipe. Only external changes (e.g.
// tapping a year) should drive the track back to the selected card.
function nearest() {
  const el = track.value
  if (!el || el.children.length < 2) return 0
  const first = el.children[0].getBoundingClientRect()
  const step = el.children[1].getBoundingClientRect().left - first.left
  const mid = el.getBoundingClientRect().left + el.clientWidth / 2
  return Math.round((mid - first.left - first.width / 2) / step)
}
function browse() {
  if (!swiping || !props.open) return
  const event = events.value[nearest()]
  if (event && event.id !== props.active) emit('browse', event.id)
}
onMounted(() => center(false))
watch(
  index,
  () => {
    if (swiping && props.open && nearest() === index.value) return
    center(props.open)
  },
  { flush: 'post' },
)
watch(
  () => props.open,
  () => center(false),
  { flush: 'post' },
)

function select(event: NavEvent) {
  if (event.id === props.active) emit('pick', event)
  else emit('browse', event.id)
}
function key(e: KeyboardEvent) {
  const el = track.value
  if (!el || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  e.preventDefault()
  const forward = (e.key === 'ArrowRight') !== (getComputedStyle(el).direction === 'rtl')
  const last = events.value.length - 1
  const i =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? last
        : Math.max(0, Math.min(last, index.value + (forward ? 1 : -1)))
  emit('browse', events.value[i].id)
  const button = el.children[i] as HTMLElement
  button.focus({ preventScroll: true })
}
</script>

<template>
  <div
    ref="track"
    class="events"
    role="region"
    aria-label="Timeline events"
    aria-roledescription="carousel"
    @touchmove.passive="swiping = true"
    @wheel.passive="swiping = true"
    @scroll.passive="browse"
    @keydown="key"
  >
    <button
      v-for="(event, i) in events"
      :key="event.id"
      type="button"
      class="event"
      :class="{ selected: i === index }"
      :tabindex="i === index ? 0 : -1"
      :aria-label="
        [
          i === index ? 'Read' : 'Preview',
          captions[i],
          event.label,
          i + 1 + ' of ' + events.length,
        ].join(', ')
      "
      @click="select(event)"
    >
      <img
        v-if="event.image"
        :src="event.image.src"
        alt=""
        loading="lazy"
      >
      <span class="text">
        <span class="when">{{ captions[i] }}</span>
        <strong>{{ event.label }}</strong>
        <span class="summary">{{ event.sourceText }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.events {
  --card: min(82%, 380px);
  display: flex;
  gap: var(--spacing-50);
  mask-image: linear-gradient(
    to right,
    transparent,
    black 16px,
    black calc(100% - 16px),
    transparent
  );
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  flex: none;
  height: calc(var(--extent) - 28px);
  scrollbar-width: none;
  padding-block: 4px;
  box-sizing: border-box;
}
@media (min-width: 1200px) {
  .events {
    --card: calc((100% - 2 * var(--spacing-50)) / 3);
    mask-image: none;
  }
}
.event {
  flex: 0 0 var(--card);
  min-width: 0;
  box-sizing: border-box;
  scroll-snap-align: center;
  display: flex;
  align-items: center;
  gap: var(--spacing-75);
  padding: var(--spacing-75);
  border: 1px solid var(--border-color-subtle);
  border-radius: 10px;
  background: var(--background-color-neutral-subtle);
  color: var(--color-base);
  text-align: start;
  font: inherit;
  cursor: pointer;
  transition:
    background-color 140ms ease-out,
    transform 100ms ease-out;
}
.event:first-child {
  margin-inline-start: calc((100% - var(--card)) / 2);
}
.event:last-child {
  margin-inline-end: calc((100% - var(--card)) / 2);
}
.selected {
  background: var(--background-color-base);
  border-color: var(--border-color-base);
}
.event:active {
  transform: scale(0.98);
}
.event:focus-visible {
  outline: 2px solid var(--color-progressive);
  outline-offset: -2px;
}
.event img {
  flex: none;
  width: 30%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--border-radius-base);
}
.text {
  min-width: 0;
}
.when,
.summary {
  font-size: var(--font-size-small);
  line-height: 18px;
}
.when {
  display: block;
  color: var(--color-subtle);
  font-variant-numeric: tabular-nums;
}
strong,
.summary {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
  -webkit-line-clamp: 2;
}
strong {
  color: var(--color-progressive);
  font-size: var(--font-size-medium);
  line-height: 20px;
  margin-block: 4px;
}
@media (hover: hover) and (pointer: fine) {
  .event:hover strong {
    text-decoration: underline;
  }
}
@media (prefers-reduced-motion: reduce) {
  .event {
    transition: none;
  }
  .event:active {
    transform: none;
  }
}
</style>
