package br.com.singlebroker.api;

import br.com.singlebroker.security.SingleBrokerAuthenticationProvider;
import dao.UsuarioDao;
import enums.PerfilUsuario;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import model.UsuarioModel;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import util.Senhas;
import util.Validador;

import java.time.LocalDateTime;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthApiController {
    private final UsuarioDao usuarios = new UsuarioDao();
    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository contextRepository;

    public AuthApiController(AuthenticationManager authenticationManager,
            SecurityContextRepository contextRepository) {
        this.authenticationManager = authenticationManager;
        this.contextRepository = contextRepository;
    }

    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken());
    }

    @GetMapping("/status")
    public Map<String, Boolean> status() {
        return Map.of("configured", !usuarios.listar().isEmpty());
    }

    @PostMapping("/setup")
    public ResponseEntity<?> setup(@RequestBody SetupRequest request,
            HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
        if (!usuarios.listar().isEmpty()) return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("message", "O administrador inicial já foi criado."));
        String nome = Validador.obrigatorio(request.name(), "o nome");
        String email = Validador.email(request.email(), true);
        String senha = Senhas.gerar(request.password());
        UsuarioModel admin = new UsuarioModel();
        admin.setNome(nome);
        admin.setEmail(email);
        admin.setSenha(senha);
        admin.setPerfil(PerfilUsuario.ADMINISTRADOR);
        admin.setAtivo(true);
        admin.setDataCadastro(LocalDateTime.now());
        usuarios.salvar(admin);
        return autenticar(email, request.password(), servletRequest, servletResponse);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request,
            HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
        return autenticar(Validador.obrigatorio(request.email(), "o e-mail"), request.password(), servletRequest, servletResponse);
    }

    private ResponseEntity<?> autenticar(String email, String senha,
            HttpServletRequest request, HttpServletResponse response) {
        Authentication authentication = authenticationManager.authenticate(
                UsernamePasswordAuthenticationToken.unauthenticated(email, senha));
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contextRepository.saveContext(context, request, response);
        return ResponseEntity.ok(userView(SingleBrokerAuthenticationProvider.usuario(authentication)));
    }

    @GetMapping("/session")
    public Map<String, Object> session(Authentication authentication) {
        return userView(SingleBrokerAuthenticationProvider.usuario(authentication));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        SecurityContextHolder.clearContext();
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        return ResponseEntity.noContent().build();
    }

    private static Map<String, Object> userView(UsuarioModel user) {
        return Map.of("id", user.getId(), "name", user.getNome(), "email", user.getEmail(),
                "role", SingleBrokerAuthenticationProvider.perfilExibicao(user.getPerfil()));
    }

    public record LoginRequest(String email, String password) { }
    public record SetupRequest(String name, String email, String password) { }
}
