<template>
  <section class="quorum" :class="{ 'quorum--met': met }" aria-live="polite">
    <div class="quorum__count">
      <span :key="present" class="quorum__present">{{ present }}</span>
      <span class="quorum__unit">{{ unit }}</span>
    </div>

    <div
      class="quorum__track"
      role="progressbar"
      :aria-valuenow="present"
      :aria-valuemin="0"
      :aria-valuemax="scale"
      :aria-label="`${present} ${unit}，開會門檻 ${required}`"
    >
      <div class="quorum__fill" :style="{ transform: `scaleX(${Math.min(present / scale, 1)})` }"></div>
      <div class="quorum__mark" :style="{ left: `${Math.min(required / scale, 1) * 100}%` }"></div>
    </div>

    <div class="quorum__status">
      <q-icon :name="met ? 'check_circle' : 'hourglass_top'" aria-hidden="true" />
      <span v-if="met">已達法定開會人數門檻</span>
      <span v-else>未達法定開會人數門檻，還差 {{ required - present }} 人</span>
    </div>
    <p class="quorum__detail">開會門檻 {{ required }} 人<template v-if="detail">，{{ detail }}</template></p>
  </section>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

/** How many have signed in against how many the meeting needs, with the threshold marked on the bar. */
const props = defineProps<{
  present: number;
  required: number;
  /** Everyone who could sign in; the bar runs to it. */
  total?: number | undefined;
  /** Said after the threshold, e.g. "班代總額 32，請假 2". */
  detail?: string | undefined;
  unit?: string | undefined;
}>();

const unit = computed(() => props.unit ?? '人已簽到');
const met = computed(() => props.present >= props.required);
const scale = computed(() => Math.max(props.total || Math.max(props.required * 2, props.present), props.present, 1));
</script>
