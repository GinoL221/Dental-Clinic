package com.dh.dentalClinicMVC.dto;

import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.jspecify.annotations.Nullable;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DashboardSnapshotDTO {

  private Long totalAppointments;
  private Long totalDentists;
  private Long totalPatients;
  private Long todayAppointments;
  private Long todayCancelledAppointments = 0L;
  private List<DashboardStatsDTO.MonthlyStatsDTO> monthlyStats;
  private List<UpcomingAppointmentDTO> upcomingAppointments;
  private List<StatusCountDTO> statusBreakdown;
  private List<DentistCountDTO> dentistBreakdown;
  private List<DailyLoadDTO> dailyLoad = new ArrayList<>();
  private boolean dailyLoadCapped = false;
  private List<InProgressDentistDTO> inProgressByDentist = new ArrayList<>();

  public Long getTotalAppointments() {
    return totalAppointments;
  }

  public void setTotalAppointments(Long totalAppointments) {
    this.totalAppointments = totalAppointments;
  }

  public Long getTotalDentists() {
    return totalDentists;
  }

  public void setTotalDentists(Long totalDentists) {
    this.totalDentists = totalDentists;
  }

  public Long getTotalPatients() {
    return totalPatients;
  }

  public void setTotalPatients(Long totalPatients) {
    this.totalPatients = totalPatients;
  }

  public Long getTodayAppointments() {
    return todayAppointments;
  }

  public void setTodayAppointments(Long todayAppointments) {
    this.todayAppointments = todayAppointments;
  }

  public Long getTodayCancelledAppointments() {
    return todayCancelledAppointments;
  }

  public void setTodayCancelledAppointments(Long todayCancelledAppointments) {
    this.todayCancelledAppointments = todayCancelledAppointments;
  }

  public List<DashboardStatsDTO.MonthlyStatsDTO> getMonthlyStats() {
    return monthlyStats;
  }

  public void setMonthlyStats(List<DashboardStatsDTO.MonthlyStatsDTO> monthlyStats) {
    this.monthlyStats = monthlyStats;
  }

  public List<UpcomingAppointmentDTO> getUpcomingAppointments() {
    return upcomingAppointments;
  }

  public void setUpcomingAppointments(List<UpcomingAppointmentDTO> upcomingAppointments) {
    this.upcomingAppointments = upcomingAppointments;
  }

  public List<StatusCountDTO> getStatusBreakdown() {
    return statusBreakdown;
  }

  public void setStatusBreakdown(List<StatusCountDTO> statusBreakdown) {
    this.statusBreakdown = statusBreakdown;
  }

  public List<DentistCountDTO> getDentistBreakdown() {
    return dentistBreakdown;
  }

  public void setDentistBreakdown(List<DentistCountDTO> dentistBreakdown) {
    this.dentistBreakdown = dentistBreakdown;
  }

  public List<DailyLoadDTO> getDailyLoad() {
    return dailyLoad;
  }

  public void setDailyLoad(List<DailyLoadDTO> dailyLoad) {
    this.dailyLoad = dailyLoad;
  }

  public boolean isDailyLoadCapped() {
    return dailyLoadCapped;
  }

  public void setDailyLoadCapped(boolean dailyLoadCapped) {
    this.dailyLoadCapped = dailyLoadCapped;
  }

  public List<InProgressDentistDTO> getInProgressByDentist() {
    return inProgressByDentist;
  }

  public void setInProgressByDentist(List<InProgressDentistDTO> inProgressByDentist) {
    this.inProgressByDentist = inProgressByDentist;
  }

  public static DashboardSnapshotDTO withDefaults() {
    DashboardSnapshotDTO snapshot = new DashboardSnapshotDTO();
    snapshot.totalAppointments = 0L;
    snapshot.totalDentists = 0L;
    snapshot.totalPatients = 0L;
    snapshot.todayAppointments = 0L;
    snapshot.todayCancelledAppointments = 0L;
    snapshot.monthlyStats = new ArrayList<>();
    snapshot.upcomingAppointments = new ArrayList<>();
    snapshot.statusBreakdown = new ArrayList<>();
    snapshot.dentistBreakdown = new ArrayList<>();
    snapshot.dailyLoad = new ArrayList<>();
    snapshot.dailyLoadCapped = false;
    snapshot.inProgressByDentist = new ArrayList<>();
    return snapshot;
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class UpcomingAppointmentDTO {
    private Long id;
    private String patientName;
    private @Nullable Long dentistId;
    private String dentistName;
    private String date;
    private String time;
    private String status;
    private @Nullable String treatmentName;
    private @Nullable Integer durationMinutes;

    public UpcomingAppointmentDTO(
        Long id, String patientName, String dentistName, String date, String time, String status) {
      this(id, patientName, null, dentistName, date, time, status, null, null);
    }

    public Long getId() {
      return id;
    }

    public void setId(Long id) {
      this.id = id;
    }

    public String getPatientName() {
      return patientName;
    }

    public void setPatientName(String patientName) {
      this.patientName = patientName;
    }

    public @Nullable Long getDentistId() {
      return dentistId;
    }

    public void setDentistId(@Nullable Long dentistId) {
      this.dentistId = dentistId;
    }

    public String getDentistName() {
      return dentistName;
    }

    public void setDentistName(String dentistName) {
      this.dentistName = dentistName;
    }

    public String getDate() {
      return date;
    }

    public void setDate(String date) {
      this.date = date;
    }

    public String getTime() {
      return time;
    }

    public void setTime(String time) {
      this.time = time;
    }

    public String getStatus() {
      return status;
    }

    public void setStatus(String status) {
      this.status = status;
    }
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class StatusCountDTO {
    private String status;
    private Long count;

    public String getStatus() {
      return status;
    }

    public void setStatus(String status) {
      this.status = status;
    }

    public Long getCount() {
      return count;
    }

    public void setCount(Long count) {
      this.count = count;
    }
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class DentistCountDTO {
    private Long dentistId;
    private String dentistName;
    private Long count;

    public Long getDentistId() {
      return dentistId;
    }

    public void setDentistId(Long dentistId) {
      this.dentistId = dentistId;
    }

    public String getDentistName() {
      return dentistName;
    }

    public void setDentistName(String dentistName) {
      this.dentistName = dentistName;
    }

    public Long getCount() {
      return count;
    }

    public void setCount(Long count) {
      this.count = count;
    }
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class DailyLoadDTO {
    private String date;
    private Long count;

    public String getDate() {
      return date;
    }

    public void setDate(String date) {
      this.date = date;
    }

    public Long getCount() {
      return count;
    }

    public void setCount(Long count) {
      this.count = count;
    }
  }

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  public static class InProgressDentistDTO {
    private Long appointmentId;
    private Long dentistId;
    private String patientName;
    private String date;
    private String time;
    private @Nullable String treatmentName;
    private @Nullable Integer durationMinutes;

    public InProgressDentistDTO(
        Long appointmentId, Long dentistId, String patientName, String date, String time) {
      this(appointmentId, dentistId, patientName, date, time, null, null);
    }

    public Long getAppointmentId() {
      return appointmentId;
    }

    public void setAppointmentId(Long appointmentId) {
      this.appointmentId = appointmentId;
    }

    public Long getDentistId() {
      return dentistId;
    }

    public void setDentistId(Long dentistId) {
      this.dentistId = dentistId;
    }

    public String getPatientName() {
      return patientName;
    }

    public void setPatientName(String patientName) {
      this.patientName = patientName;
    }

    public String getDate() {
      return date;
    }

    public void setDate(String date) {
      this.date = date;
    }

    public String getTime() {
      return time;
    }

    public void setTime(String time) {
      this.time = time;
    }
  }
}
