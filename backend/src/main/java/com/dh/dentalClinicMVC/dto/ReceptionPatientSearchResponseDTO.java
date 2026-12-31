package com.dh.dentalClinicMVC.dto;

import java.util.List;

/** At most ten results; hasMore asks reception to narrow the search. */
public record ReceptionPatientSearchResponseDTO(
    List<ReceptionPatientSearchResultDTO> results, boolean hasMore) {}
