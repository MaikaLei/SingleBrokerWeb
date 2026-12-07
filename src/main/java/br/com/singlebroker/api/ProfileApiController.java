package br.com.singlebroker.api;

import dao.MinhaPaginaDao;
import jakarta.servlet.http.HttpSession;
import model.MinhaPaginaModel;
import model.UsuarioModel;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import service.MinhaPaginaService;
import util.SessaoUsuario;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.io.IOException;

@RestController
@RequestMapping("/api/profile")
@PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR')")
public class ProfileApiController {
    private static final long PHOTO_LIMIT = 5L * 1024 * 1024;
    private final MinhaPaginaDao pages = new MinhaPaginaDao();

    @GetMapping
    public ProfileView get() {
        return view(pages.carregar(), currentUser());
    }

    @PutMapping
    public ProfileView save(@RequestBody ProfileInput input) {
        MinhaPaginaModel page = pages.carregar();
        page.setNomeProfissional(input.name()); page.setCargo(input.role()); page.setTitulo(input.title());
        page.setCreci(input.creci()); page.setDescricao(input.description()); page.setBibliografia(input.biography());
        page.setTelefone(input.phone()); page.setEmail(input.email()); page.setInstagram(input.instagram());
        service().salvar(page);
        return view(pages.carregar(), currentUser());
    }

    @PostMapping(value = "/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ProfileView photo(@RequestParam("file") MultipartFile file) throws IOException {
        if (file == null || file.isEmpty() || file.getSize() > PHOTO_LIMIT)
            throw new IllegalArgumentException("Selecione uma foto não vazia de até 5 MB.");
        byte[] content = file.getBytes();
        if (ImageIO.read(new ByteArrayInputStream(content)) == null)
            throw new IllegalArgumentException("O arquivo selecionado não é uma imagem válida.");
        MinhaPaginaModel page = pages.carregar();
        page.setFoto(content);
        page.setFotoNome(safeName(file.getOriginalFilename()));
        service().salvar(page);
        return view(pages.carregar(), currentUser());
    }

    @GetMapping("/photo")
    public ResponseEntity<byte[]> photo() {
        MinhaPaginaModel page = pages.carregar();
        if (page.getFoto() == null || page.getFoto().length == 0) return ResponseEntity.notFound().build();
        MediaType type = MediaTypeFactory.getMediaType(page.getFotoNome() == null ? "" : page.getFotoNome())
                .orElse(MediaType.APPLICATION_OCTET_STREAM);
        return ResponseEntity.ok().contentType(type).header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(page.getFoto());
    }

    private MinhaPaginaService service() { return new MinhaPaginaService(pages); }
    private static UsuarioModel currentUser() { return SessaoUsuario.getUsuarioLogado(); }

    private static ProfileView view(MinhaPaginaModel page, UsuarioModel user) {
        return new ProfileView(page.getNomeProfissional() == null ? user.getNome() : page.getNomeProfissional(),
                page.getCargo() == null ? "Corretor de imóveis" : page.getCargo(), page.getTitulo(), page.getCreci(),
                page.getDescricao(), page.getBibliografia(), page.getTelefone(),
                page.getEmail() == null ? user.getEmail() : page.getEmail(), page.getInstagram(),
                page.getFotoNome(), page.getFoto() == null || page.getFoto().length == 0 ? "" : "/api/profile/photo");
    }

    private static String safeName(String name) {
        if (name == null || name.isBlank()) return "foto-perfil";
        String normalized = name.replace('\\', '/');
        return normalized.substring(normalized.lastIndexOf('/') + 1);
    }

    public record ProfileInput(String name, String role, String title, String creci,
            String description, String biography, String phone, String email, String instagram) { }
    public record ProfileView(String name, String role, String title, String creci, String description,
            String biography, String phone, String email, String instagram, String photoName, String photoUrl) { }
}
