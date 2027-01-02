package com.dh.dentalClinicMVC.configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Compares the API with the contract kept in {@code docs/openapi.json}, so that a change consumers
 * can see is always part of the diff. After an intended change, rewrite the file with {@code ./mvnw
 * test -Dtest=OpenApiContractTest -Dopenapi.update=true}.
 */
@SpringBootTest
@AutoConfigureMockMvc
class OpenApiContractTest {

  private static final Path CONTRACT = Path.of("..", "docs", "openapi.json");

  private static final String EMPTY_200 =
      "post /specialties/dentists/{dentistId}/specialties/{specialtyId}";

  private static final JsonMapper JSON =
      JsonMapper.builder()
          .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
          .enable(SerializationFeature.INDENT_OUTPUT)
          .build();

  @Autowired private MockMvc mockMvc;

  @Test
  @DisplayName("docs/openapi.json must match the API")
  void contractMatchesTheApi() throws Exception {
    String current = currentContract();
    if (Boolean.getBoolean("openapi.update")) {
      Files.writeString(CONTRACT, current);
    }
    assertThat(CONTRACT).exists();
    assertThat(Files.readString(CONTRACT))
        .as(
            "The API changed. If it was intended, run: ./mvnw test -Dtest=OpenApiContractTest"
                + " -Dopenapi.update=true")
        .isEqualTo(current);
  }

  @Test
  @DisplayName("Every operation must say what it does and what it answers when it works")
  @SuppressWarnings("unchecked")
  void everyOperationDeclaresItsSuccess() throws Exception {
    Map<String, Object> document = JSON.readValue(currentContract(), Map.class);
    Map<String, Map<String, Map<String, Object>>> paths =
        (Map<String, Map<String, Map<String, Object>>>) document.get("paths");
    List<String> incomplete = new ArrayList<>();
    paths.forEach(
        (path, operations) ->
            operations.forEach(
                (method, operation) -> {
                  Map<String, Map<String, Object>> responses =
                      (Map<String, Map<String, Object>>) operation.get("responses");
                  List<String> success =
                      responses.keySet().stream().filter(code -> code.startsWith("2")).toList();
                  boolean described = operation.get("summary") != null;
                  // Only 204 answers without a body, and one operation that answers an empty 200.
                  boolean empty =
                      success.equals(List.of("204")) || EMPTY_200.equals(method + " " + path);
                  boolean complete =
                      success.size() == 1
                          && empty != responses.get(success.get(0)).containsKey("content");
                  if (!described || !complete) {
                    incomplete.add(method + " " + path + " " + success);
                  }
                }));
    assertThat(paths).isNotEmpty();
    assertThat(incomplete).isEmpty();
  }

  @SuppressWarnings("unchecked")
  private String currentContract() throws Exception {
    String body =
        mockMvc
            .perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    Map<String, Object> document = JSON.readValue(body, Map.class);
    // The address of whoever asks, not part of the contract.
    document.remove("servers");
    // Listed in loading order.
    ((List<Map<String, String>>) document.get("tags"))
        .sort(Comparator.comparing(t -> t.get("name")));
    return JSON.writeValueAsString(document).replace("\r\n", "\n") + "\n";
  }
}
