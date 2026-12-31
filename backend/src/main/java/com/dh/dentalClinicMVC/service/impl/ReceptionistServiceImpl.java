package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.dto.ReceptionistRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.ResourceInUseException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IReceptionistService;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReceptionistServiceImpl implements IReceptionistService {

  private static final Logger log = LoggerFactory.getLogger(ReceptionistServiceImpl.class);

  private final IUserRepository userRepository;
  private final UserPasswordPolicy passwordPolicy;
  private final PasswordEncoder passwordEncoder;

  public ReceptionistServiceImpl(
      IUserRepository userRepository,
      UserPasswordPolicy passwordPolicy,
      PasswordEncoder passwordEncoder) {
    this.userRepository = userRepository;
    this.passwordPolicy = passwordPolicy;
    this.passwordEncoder = passwordEncoder;
  }

  @Override
  @Transactional(readOnly = true)
  public List<ReceptionistResponseDTO> findAll() {
    return userRepository.findByRoleOrderByLastNameAscFirstNameAscIdAsc(Role.RECEPTIONIST).stream()
        .map(user -> toResponse(user, null))
        .toList();
  }

  @Override
  @Transactional
  public ReceptionistResponseDTO create(ReceptionistRequestDTO request) {
    // Any user type counts; a concurrent insert is caught by the unique constraint.
    if (userRepository.findByEmail(request.email()).isPresent()) {
      throw new DuplicateResourceException("El email ya está registrado");
    }

    UserPasswordPolicy.PasswordResolution password =
        passwordPolicy.resolveForCreate(null, request.firstName(), request.lastName(), null);
    User user = new User();
    user.setFirstName(request.firstName());
    user.setLastName(request.lastName());
    user.setEmail(request.email());
    user.setRole(Role.RECEPTIONIST);
    user.setPassword(password.encodedPassword());
    user.setMustChangePassword(password.mustChangePassword());

    return toResponse(userRepository.save(user), password.rawPassword());
  }

  @Override
  @Transactional
  public ReceptionistResponseDTO resetPassword(Long id) throws ResourceNotFoundException {
    // Any other kind of account answers like a missing one: this never resets an administrator.
    User user =
        userRepository
            .findById(id)
            .filter(found -> found.getRole() == Role.RECEPTIONIST)
            .orElseThrow(
                () -> new ResourceNotFoundException("No se encontró la cuenta de recepción"));
    int tokenVersion = user.getTokenVersion();
    String temporaryPassword = passwordPolicy.generateSecureTemporaryPassword();

    // The token version bump closes the open sessions, like a password change does.
    if (userRepository.replaceWithTemporaryPassword(
            id, tokenVersion, passwordEncoder.encode(temporaryPassword))
        == 0) {
      throw new ResourceInUseException(
          "La cuenta cambió mientras generábamos la contraseña. Volvé a intentarlo.");
    }
    log.info("Temporary password regenerated for receptionist id {}", id);
    return toResponse(user, temporaryPassword);
  }

  private ReceptionistResponseDTO toResponse(User user, @Nullable String temporaryPassword) {
    return new ReceptionistResponseDTO(
        user.getId(), user.getFirstName(), user.getLastName(), user.getEmail(), temporaryPassword);
  }
}
