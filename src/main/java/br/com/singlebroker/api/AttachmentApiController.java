package br.com.singlebroker.api;

import dao.DocumentoDao;
import dao.FotoDao;
import jakarta.persistence.EntityManager;
import model.AnexoModel;
import model.DocumentoModel;
import model.FotoModel;
import model.ImovelModel;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import util.JPAUtil;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/properties/{propertyId}/attachments")
@PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR','ASSISTENTE')")
public class AttachmentApiController {
    private static final long LIMIT = 5L * 1024 * 1024;
    private final FotoDao photos = new FotoDao();
    private final DocumentoDao documents = new DocumentoDao();

    @PostMapping(value = "/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<AttachmentView> uploadPhotos(@PathVariable String propertyId,
            @RequestParam("files") List<MultipartFile> files) throws IOException {
        Long id = parseId(propertyId);
        requireProperty(id);
        var newFiles = files.stream().map(file -> {
            byte[] bytes = read(file);
            try {
                if (ImageIO.read(new ByteArrayInputStream(bytes)) == null)
                    throw new IllegalArgumentException("O arquivo " + safeName(file) + " não é uma imagem válida.");
            } catch (IOException exception) {
                throw new IllegalArgumentException("Não foi possível validar a imagem " + safeName(file) + ".");
            }
            FotoModel photo = new FotoModel(); photo.setNome(safeName(file)); photo.setConteudo(bytes); return photo;
        }).toList();
        photos.salvar(id, newFiles, List.of());
        return photos.listar(id).stream().map(a -> view("photo", a)).toList();
    }

    @PostMapping(value = "/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<AttachmentView> uploadDocuments(@PathVariable String propertyId,
            @RequestParam("files") List<MultipartFile> files) {
        Long id = parseId(propertyId);
        requireProperty(id);
        List<DocumentoModel> newFiles = files.stream().map(file -> {
            DocumentoModel document = new DocumentoModel(); document.setNome(safeName(file));
            document.setConteudo(read(file)); return document;
        }).toList();
        documents.salvar(id, newFiles, List.of());
        return documents.listar(id).stream().map(a -> view("document", a)).toList();
    }

    @GetMapping("/{kind}/{attachmentId}")
    public ResponseEntity<ByteArrayResource> download(@PathVariable String propertyId,
            @PathVariable String kind, @PathVariable Long attachmentId) {
        AnexoModel attachment = find(kind, parseId(propertyId), attachmentId);
        var headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename(attachment.getNome(), StandardCharsets.UTF_8).build());
        return ResponseEntity.ok().headers(headers).contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(new ByteArrayResource(attachment.getConteudo()));
    }

    @GetMapping("/photos/{attachmentId}/preview")
    public ResponseEntity<byte[]> previewPhoto(@PathVariable String propertyId, @PathVariable Long attachmentId) {
        FotoModel photo = (FotoModel) find("photo", parseId(propertyId), attachmentId);
        MediaType type = MediaTypeFactory.getMediaType(photo.getNome()).orElse(MediaType.APPLICATION_OCTET_STREAM);
        return ResponseEntity.ok().contentType(type).header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(photo.getConteudo());
    }

    @DeleteMapping("/{kind}/{attachmentId}")
    public Map<String, String> delete(@PathVariable String propertyId,
            @PathVariable String kind, @PathVariable Long attachmentId) {
        Long id = parseId(propertyId);
        find(kind, id, attachmentId);
        if ("photo".equals(kind)) photos.salvar(id, List.of(), List.of(attachmentId));
        else if ("document".equals(kind)) documents.salvar(id, List.of(), List.of(attachmentId));
        return Map.of("message", "Anexo excluído.");
    }

    private AnexoModel find(String kind, Long propertyId, Long attachmentId) {
        if ("photo".equals(kind)) return photos.listar(propertyId).stream()
                .filter(a -> attachmentId.equals(a.getId())).findFirst().orElseThrow(() -> new IllegalArgumentException("Foto não encontrada."));
        if ("document".equals(kind)) return documents.listar(propertyId).stream()
                .filter(a -> attachmentId.equals(a.getId())).findFirst().orElseThrow(() -> new IllegalArgumentException("Documento não encontrado."));
        throw new IllegalArgumentException("Tipo de anexo inválido.");
    }

    private static void requireProperty(Long id) {
        try (EntityManager em = JPAUtil.getEntityManager()) {
            if (em.find(ImovelModel.class, id) == null) throw new IllegalArgumentException("Imóvel não encontrado.");
        }
    }

    private static byte[] read(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > LIMIT)
            throw new IllegalArgumentException("Escolha arquivos não vazios de até 5 MB cada.");
        try { return file.getBytes(); }
        catch (IOException exception) { throw new IllegalArgumentException("Não foi possível ler o arquivo enviado."); }
    }

    private static String safeName(MultipartFile file) {
        String name = file == null ? null : file.getOriginalFilename();
        if (name == null || name.isBlank()) return "arquivo";
        String cleaned = name.replace('\\', '/');
        return cleaned.substring(cleaned.lastIndexOf('/') + 1);
    }

    private static Long parseId(String value) {
        String digits = value == null ? "" : value.replaceAll("\\D", "");
        if (digits.isEmpty()) throw new IllegalArgumentException("Identificador de imóvel inválido.");
        return Long.parseLong(digits);
    }

    private static AttachmentView view(String kind, AnexoModel attachment) {
        return new AttachmentView(attachment.getId(), kind, attachment.getNome());
    }

    public record AttachmentView(Long id, String kind, String name) { }
}
