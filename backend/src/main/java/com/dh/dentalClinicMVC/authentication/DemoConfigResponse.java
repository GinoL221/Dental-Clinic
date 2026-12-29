package com.dh.dentalClinicMVC.authentication;

import java.util.List;

/** Public, secret-free description of the demo mode the server is actually running. */
public record DemoConfigResponse(
    boolean demoMode, boolean demoResetEnabled, List<String> appointmentReasons) {}
