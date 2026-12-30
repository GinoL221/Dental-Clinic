package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.dto.ReceptionistRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IReceptionistService;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReceptionistServiceImpl implements IReceptionistService {

  private final IUserRepository userRepository;
  private final UserPasswordPolicy passwordPolicy;

  public ReceptionistServiceImpl(
      IUserRepository userRepository, UserPasswordPolicy passwordPolicy) {
    this.userRepository = userRepository;
    this.passwordPolicy = passwordPolicy;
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

  private ReceptionistResponseDTO toResponse(User user, @Nullable String temporaryPassword) {
    return new ReceptionistResponseDTO(
        user.getId(), user.getFirstName(), user.getLastName(), user.getEmail(), temporaryPassword);
  }
}
