<script>
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";

  /**
   * The time range and the treatment of one appointment, for a table cell.
   *
   * @type {{ time?: string, durationMinutes?: number | null, treatmentName?: string | null }}
   */
  export let appointment;
</script>

<span class="appointment-slot">
  <span class="appointment-range">{appointmentRange(appointment) || "N/A"}</span
  >
  <span class="appointment-treatment">{appointmentTreatment(appointment)}</span>
</span>
