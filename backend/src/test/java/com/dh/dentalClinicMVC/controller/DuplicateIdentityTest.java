package com.dh.dentalClinicMVC.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import com.jayway.jsonpath.JsonPath;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Saving is the only check for data already in use, so every unique field is covered here. */
@SpringBootTest
@AutoConfigureMockMvc
@WithMockAppUser(role = Role.ADMIN)
@Transactional
class DuplicateIdentityTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;

  @ParameterizedTest
  @CsvSource({
    "/dentists, email, El email ya está registrado",
    "/dentists, registrationNumber, La matrícula ya está registrada",
    "/patients, email, El email ya está registrado",
    "/patients, cardIdentity, El DNI ya está registrado"
  })
  void dataInUseIsRejectedOnCreateAndUpdate(String path, String field, String message)
      throws Exception {
    Map<String, Object> first = person(path, 1);
    send(post(path), first).andExpect(status().isCreated());

    Map<String, Object> repeated = person(path, 2);
    repeated.put(field, first.get(field));
    send(post(path), repeated)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(message));

    Map<String, Object> second = person(path, 2);
    Number id =
        JsonPath.read(
            send(post(path), second)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.id");
    send(put(path + "/" + id), repeated)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(message));
    mockMvc
        .perform(get(path + "/" + id))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$." + field).value(second.get(field)));
  }

  private ResultActions send(MockHttpServletRequestBuilder request, Map<String, Object> body)
      throws Exception {
    return mockMvc.perform(
        request
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private static Map<String, Object> person(String path, int number) {
    Map<String, Object> body = new HashMap<>();
    body.put("firstName", "Ana");
    body.put("lastName", "Paz");
    body.put("email", "duplicate" + number + "@example.com");
    if (path.equals("/dentists")) {
      body.put("registrationNumber", 771000 + number);
    } else {
      body.put("cardIdentity", 47710000 + number);
      body.put("admissionDate", "2026-01-05");
      body.put("phone", "11 5555 0000");
    }
    return body;
  }
}
