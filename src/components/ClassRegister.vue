<template>
  <div class="register" :class="{ 'register--large': large }">
    <div v-for="row of rows" :key="row.grade" class="register__row" :class="{ 'register__row--unlabelled': !labelled }">
      <div v-if="labelled" class="register__grade">{{ row.label }}</div>
      <ul class="register__seats">
        <li v-for="(seat, index) of row.seats" :key="seat.clazz">
          <component
            :is="removable && seat.status === 'present' ? 'button' : 'div'"
            :type="removable && seat.status === 'present' ? 'button' : undefined"
            class="seat"
            :class="[`seat--${seat.status}`, { 'seat--removable': removable && seat.status === 'present' }]"
            :style="{ '--i': index }"
            :aria-label="describe(seat)"
            @click="removable && seat.status === 'present' && emit('remove', seat.clazz)"
          >
            <span class="seat__class">{{ seat.clazz }}</span>
            <span class="seat__mark" aria-hidden="true">{{ marks[seat.status] }}</span>
            <span v-if="removable && seat.status === 'present'" class="seat__remove" aria-hidden="true">移除</span>
          </component>
        </li>
      </ul>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { Seat, SeatRow, SeatStatus } from 'src/lib/register';

/**
 * The sign-in book of the assembly: one tile per class, stamped when the class is present. The status
 * is carried by the fill and by a mark, never by colour alone, and is spelled out for screen readers.
 */
const props = defineProps<{
  rows: SeatRow[];
  /** Show the grade at the start of each row. */
  labelled?: boolean;
  /** Present tiles become buttons that ask to remove the class. */
  removable?: boolean;
  /** For the projector, read from the back of the room. */
  large?: boolean;
  /** What a present tile means on this screen. */
  presentLabel?: string;
}>();
const emit = defineEmits<{ remove: [clazz: string] }>();

const marks: Record<SeatStatus, string> = { present: '✓', excused: '假', pending: '' };

function describe(seat: Seat): string {
  const state = { present: props.presentLabel ?? '已簽到', excused: '請假', pending: '尚未' + (props.presentLabel ?? '簽到').replace('已', '') }[seat.status];
  return `${seat.clazz} 班，${state}${props.removable && seat.status === 'present' ? '，按下移除' : ''}`;
}
</script>
