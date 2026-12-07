package util;

import model.UsuarioModel;

/** Contexto do usuário autenticado para a requisição web atual. */
public final class SessaoUsuario {
    private static final ThreadLocal<UsuarioModel> usuarioRequisicao = new ThreadLocal<>();

    private SessaoUsuario() { }

    public static UsuarioModel getUsuarioLogado() {
        return usuarioRequisicao.get();
    }

    public static void definirUsuarioDaRequisicao(UsuarioModel usuario) {
        if (usuario == null) usuarioRequisicao.remove();
        else usuarioRequisicao.set(usuario);
    }

    public static void limparUsuarioDaRequisicao() {
        usuarioRequisicao.remove();
    }

}
