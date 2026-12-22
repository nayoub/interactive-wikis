<script setup lang="ts">
import TimelineNavigation from '@/components/viz/navigate/TimelineNavigation.vue'
import DateRuler from './DateRuler.vue'

definePage({ meta: { category: 'prototype', platform: 'web' } })
</script>

<template>
  <TimelineNavigation
    standalone="ruler"
    :ruler-reader="DateRuler"
  />
</template>
