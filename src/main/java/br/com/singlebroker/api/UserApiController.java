package br.com.singlebroker.api;

import dao.UsuarioDao;
import enums.PerfilUsuario;
import jakarta.persistence.EntityManager;
import model.UsuarioModel;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import service.UsuarioService;
import util.SessaoUsuario;
import util.JPAUtil;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasRole('ADMINISTRADOR')")
public class UserApiController {
    private final UsuarioDao users = new UsuarioDao();

    @GetMapping
    public List<UserView> list() { return users.listar().stream().map(UserApiController::view).toList(); }

    @PostMapping
    public UserView create(@RequestBody UserInput input) {
        UsuarioModel user = from(input, null);
        service().salvar(user, input.password());
        return view(user);
    }

    @PutMapping("/{id}")
    public UserView update(@PathVariable String id, @RequestBody UserInput input) {
        UsuarioModel existing = find(id);
        UsuarioModel user = from(input, existing.getId());
        user.setSenha(existing.getSenha()); user.setDataCadastro(existing.getDataCadastro());
        user.setUltimoLogin(existing.getUltimoLogin());
        service().salvar(user, input.password());
        return view(user);
    }

    @PostMapping("/{id}/reset-password")
    public Map<String, String> resetPassword(@PathVariable String id, @RequestBody ResetPassword input) {
        UsuarioModel user = find(id);
        service().salvar(user, input.password());
        return Map.of("message", "Senha redefinida.");
    }

    @DeleteMapping("/{id}")
    public Map<String, String> delete(@PathVariable String id) {
        Long userId = parseId(id);
        UsuarioModel current = SessaoUsuario.getUsuarioLogado();
        if (current != null && userId.equals(current.getId()))
            throw new IllegalArgumentException("Não é possível excluir o usuário que está conectado.");
        try (EntityManager em = JPAUtil.getEntityManager()) {
            try {
                em.getTransaction().begin();
                UsuarioModel user = em.find(UsuarioModel.class, userId);
                if (user == null) throw new IllegalArgumentException("Usuário não encontrado.");
                if (Boolean.TRUE.equals(user.getAtivo()))
                    throw new IllegalArgumentException("Inative o usuário antes de excluí-lo.");
                if (referencias(em, userId) > 0)
                    throw new IllegalArgumentException("Este usuário possui imóveis, clientes ou atividades no histórico. Mantenha a conta inativa para preservar esses registros.");
                model.MinhaPaginaModel profile = em.find(model.MinhaPaginaModel.class, userId);
                if (profile != null) em.remove(profile);
                em.remove(user);
                em.getTransaction().commit();
            } catch (RuntimeException exception) {
                if (em.getTransaction().isActive()) em.getTransaction().rollback();
                throw exception;
            }
        }
        return Map.of("message", "Usuário excluído.");
    }

    private static long referencias(EntityManager em, Long userId) {
        long properties = em.createQuery("SELECT COUNT(p) FROM ImovelModel p WHERE p.usuarioCadastro.id = :id", Long.class)
                .setParameter("id", userId).getSingleResult();
        long clients = em.createQuery("SELECT COUNT(c) FROM ClienteModel c WHERE c.usuarioCadastro.id = :id", Long.class)
                .setParameter("id", userId).getSingleResult();
        long activities = em.createQuery("SELECT COUNT(a) FROM AgendaModel a WHERE a.usuario.id = :id", Long.class)
                .setParameter("id", userId).getSingleResult();
        return properties + clients + activities;
    }

    private UsuarioModel find(String id) {
        UsuarioModel user = users.buscarPorId(parseId(id));
        if (user == null) throw new IllegalArgumentException("Usuário não encontrado.");
        return user;
    }

    private UsuarioService service() {
        return new UsuarioService(users, SessaoUsuario::getUsuarioLogado, () -> {
            model.UsuarioModel current = SessaoUsuario.getUsuarioLogado();
            return current != null && current.getPerfil() == PerfilUsuario.ADMINISTRADOR;
        });
    }

    private static UsuarioModel from(UserInput input, Long id) {
        UsuarioModel user = new UsuarioModel();
        user.setId(id); user.setNome(input.name()); user.setEmail(input.email());
        user.setPerfil(profile(input.role())); user.setAtivo(input.status() == null || !"Inativo".equalsIgnoreCase(input.status()));
        user.setDataCadastro(id == null ? LocalDateTime.now() : null);
        return user;
    }

    private static PerfilUsuario profile(String value) {
        if (value == null) throw new IllegalArgumentException("Selecione o perfil do usuário.");
        return switch (value.trim().toLowerCase()) {
            case "administrador" -> PerfilUsuario.ADMINISTRADOR;
            case "assistente" -> PerfilUsuario.ASSISTENTE;
            case "corretor" -> PerfilUsuario.CORRETOR;
            default -> throw new IllegalArgumentException("Perfil de usuário inválido.");
        };
    }

    private static UserView view(UsuarioModel user) {
        return new UserView("u" + user.getId(), user.getNome(), user.getEmail(),
                br.com.singlebroker.security.SingleBrokerAuthenticationProvider.perfilExibicao(user.getPerfil()),
                Boolean.TRUE.equals(user.getAtivo()) ? "Ativo" : "Inativo",
                user.getUltimoLogin() == null ? "" : user.getUltimoLogin().toString());
    }

    private static Long parseId(String id) {
        String digits = id == null ? "" : id.replaceAll("\\D", "");
        if (digits.isEmpty()) throw new IllegalArgumentException("Identificador de usuário inválido.");
        return Long.parseLong(digits);
    }

    public record UserInput(String id, String name, String email, String role, String status, String password) { }
    public record ResetPassword(String password) { }
    public record UserView(String id, String name, String email, String role, String status, String lastAccess) { }
}
