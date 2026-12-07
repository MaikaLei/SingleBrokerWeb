package br.com.singlebroker.security;

import dao.UsuarioDao;
import enums.PerfilUsuario;
import model.UsuarioModel;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;
import java.util.List;

@Component
public class SingleBrokerAuthenticationProvider implements AuthenticationProvider {
    private final UsuarioDao usuarios = new UsuarioDao();

    @Override
    public Authentication authenticate(Authentication authentication) throws AuthenticationException {
        String email = String.valueOf(authentication.getPrincipal());
        String senha = String.valueOf(authentication.getCredentials());
        UsuarioModel usuario = usuarios.autenticar(email, senha);
        if (usuario == null) throw new BadCredentialsException("E-mail ou senha inválidos.");
        String role = "ROLE_" + usuario.getPerfil().name();
        return new UsernamePasswordAuthenticationToken(usuario, null,
                List.of(new SimpleGrantedAuthority(role)));
    }

    @Override
    public boolean supports(Class<?> authentication) {
        return UsernamePasswordAuthenticationToken.class.isAssignableFrom(authentication);
    }

    public static UsuarioModel usuario(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof UsuarioModel usuario)) return null;
        return usuario;
    }

    public static String perfilExibicao(PerfilUsuario perfil) {
        return switch (perfil) {
            case ADMINISTRADOR -> "Administrador";
            case ASSISTENTE -> "Assistente";
            case CORRETOR -> "Corretor";
        };
    }
}
