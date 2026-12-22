<script setup lang="ts">
import { h } from 'vue'
import TimelineNavigation from '@/components/viz/navigate/TimelineNavigation.vue'
import DateRuler from '../time-ruler-dates/DateRuler.vue'
import EventCarousel from './EventCarousel.vue'

definePage({ meta: { category: 'prototype', platform: 'web' } })

const CarouselReader = () => h(DateRuler, { carousel: EventCarousel })
</script>

<template>
  <TimelineNavigation
    standalone="ruler"
    :ruler-reader="CarouselReader"
  />
</template>
