package br.com.singlebroker.api;

import dao.AgendaDao;
import dao.ClienteDao;
import dao.ImovelDao;
import model.AgendaModel;
import model.ClienteModel;
import model.ImovelModel;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import service.AgendaService;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@RestController
@RequestMapping("/api/activities")
@PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR')")
public class AgendaApiController {
    private final AgendaDao agenda = new AgendaDao();
    private final ClienteDao clients = new ClienteDao();
    private final ImovelDao properties = new ImovelDao();

    @GetMapping
    public List<ActivityView> list(@RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to) {
        LocalDate start = from == null ? LocalDate.now().minusYears(1) : from;
        LocalDate end = to == null ? LocalDate.now().plusYears(5) : to;
        if (start.isAfter(end)) throw new IllegalArgumentException("A data inicial deve ser anterior à data final.");
        return service().listar(start, end).stream().map(AgendaApiController::view).toList();
    }

    @PostMapping
    public ActivityView create(@RequestBody ActivityInput input) {
        AgendaModel activity = from(input, null);
        service().salvar(activity);
        return view(find(activity.getId()));
    }

    @PutMapping("/{id}")
    public ActivityView update(@PathVariable String id, @RequestBody ActivityInput input) {
        AgendaModel activity = from(input, parseId(id));
        service().salvar(activity);
        return view(find(activity.getId()));
    }

    @DeleteMapping("/{id}")
    public Map<String, String> delete(@PathVariable String id) {
        service().excluir(parseId(id));
        return Map.of("message", "Atividade excluída.");
    }

    private AgendaService service() { return new AgendaService(agenda); }

    private AgendaModel find(Long id) {
        return agenda.listar(LocalDate.now().minusYears(10), LocalDate.now().plusYears(10)).stream()
                .filter(item -> Objects.equals(item.getId(), id)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Atividade não encontrada."));
    }

    private AgendaModel from(ActivityInput input, Long id) {
        AgendaModel a = new AgendaModel();
        a.setId(id); a.setTipo(input.type()); a.setDescricao(input.title());
        a.setData(input.date() == null ? null : LocalDate.parse(input.date()));
        a.setHorario(input.time() == null ? null : LocalTime.parse(input.time()));
        a.setDuracao(input.duration()); a.setStatus(input.status() == null || input.status().isBlank() ? "Agendada" : input.status());
        a.setObservacoes(input.notes());
        if (input.clientId() != null && !input.clientId().isBlank()) {
            ClienteModel client = clients.buscarPorId(parseDigits(input.clientId(), "cliente"));
            if (client == null) throw new IllegalArgumentException("Cliente vinculado não encontrado.");
            a.setCliente(client);
        }
        if (input.propertyId() != null && !input.propertyId().isBlank()) {
            ImovelModel property = properties.buscarPorId(parseDigits(input.propertyId(), "imóvel"));
            if (property == null) throw new IllegalArgumentException("Imóvel vinculado não encontrado.");
            a.setImovel(property);
        }
        return a;
    }

    private static ActivityView view(AgendaModel a) {
        String status = a.getStatus();
        if (status == null || status.isBlank()) status = a.isConcluida() ? "Concluída" : "Agendada";
        return new ActivityView("a" + a.getId(), a.getDescricao(), a.getTipo(), a.getData().toString(),
                a.getHorario().toString(), a.getDuracao(), status,
                a.getCliente() == null ? "" : "c" + a.getCliente().getId(),
                a.getImovel() == null ? "" : "p" + a.getImovel().getId(), a.getObservacoes());
    }

    private static Long parseId(String value) { return parseDigits(value, "atividade"); }
    private static Long parseDigits(String value, String label) {
        String digits = value == null ? "" : value.replaceAll("\\D", "");
        if (digits.isEmpty()) throw new IllegalArgumentException("Identificador de " + label + " inválido.");
        return Long.parseLong(digits);
    }

    public record ActivityInput(String id, String title, String type, String date, String time,
            String duration, String status, String clientId, String propertyId, String notes) { }
    public record ActivityView(String id, String title, String type, String date, String time,
            String duration, String status, String clientId, String propertyId, String notes) { }
}
