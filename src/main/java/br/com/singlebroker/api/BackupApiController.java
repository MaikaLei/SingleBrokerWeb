package br.com.singlebroker.api;

import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import util.BackupMySql;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/backups")
@PreAuthorize("hasRole('ADMINISTRADOR')")
public class BackupApiController {
    private static final Path DIRECTORY = Path.of("backups").toAbsolutePath().normalize();

    @GetMapping
    public List<BackupView> list() throws IOException {
        if (!Files.isDirectory(DIRECTORY)) return List.of();
        try (var files = Files.list(DIRECTORY)) {
            return files.filter(Files::isRegularFile)
                    .filter(path -> path.getFileName().toString().matches("SingleBroker-\\d{8}-\\d{6}-\\d{3}\\.sql"))
                    .map(path -> {
                        try {
                            String name = path.getFileName().toString();
                            Path key = path.resolveSibling(name.replaceFirst("\\.sql$", ".key"));
                            return new BackupView(name, Files.size(path), Files.getLastModifiedTime(path).toInstant().toString(), Files.isRegularFile(key));
                        } catch (IOException exception) { throw new IllegalStateException("Não foi possível listar os backups.", exception); }
                    }).sorted(Comparator.comparing(BackupView::created).reversed()).toList();
        }
    }

    @PostMapping
    public BackupView create() throws IOException, java.sql.SQLException {
        Path file = BackupMySql.criarBackup().toAbsolutePath().normalize();
        if (!file.startsWith(DIRECTORY)) throw new IllegalStateException("O arquivo de backup foi criado fora da pasta esperada.");
        Path key = file.resolveSibling(file.getFileName().toString().replaceFirst("\\.sql$", ".key"));
        return new BackupView(file.getFileName().toString(), Files.size(file),
                Files.getLastModifiedTime(file).toInstant().toString(), Files.isRegularFile(key));
    }

    @GetMapping("/{filename}")
    public ResponseEntity<FileSystemResource> download(@PathVariable String filename) throws IOException {
        if (!filename.matches("SingleBroker-\\d{8}-\\d{6}-\\d{3}\\.(sql|key)"))
            throw new IllegalArgumentException("Nome de arquivo de backup inválido.");
        Path file = DIRECTORY.resolve(filename).normalize();
        if (!file.startsWith(DIRECTORY) || !Files.isRegularFile(file)) return ResponseEntity.notFound().build();
        var headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename, StandardCharsets.UTF_8).build());
        return ResponseEntity.ok().headers(headers).contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(new FileSystemResource(file));
    }

    public record BackupView(String filename, long bytes, String created, boolean keyAvailable) { }
}
