package br.com.singlebroker.api;

import dao.ClienteDao;
import dao.ImovelDao;
import jakarta.persistence.EntityManager;
import jakarta.validation.Valid;
import model.ClienteModel;
import model.ClientePfModel;
import model.ClientePjModel;
import model.UsuarioModel;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import service.ClienteService;
import util.JPAUtil;
import util.SessaoUsuario;

import java.time.Clock;
import java.time.LocalDate;
import java.util.*;

@RestController
@RequestMapping("/api/clients")
@PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR','ASSISTENTE')")
public class ClientApiController {
    private final ClienteDao clientes = new ClienteDao();
    private final ImovelDao imoveis = new ImovelDao();

    @GetMapping
    public List<ClientView> list(@RequestParam(required = false) String query,
            @RequestParam(required = false) String person) {
        var result = new ArrayList<ClientView>();
        if (!"PJ".equalsIgnoreCase(person)) clientes.listarPf().stream()
                .filter(c -> matches(query, c.getNome(), c.getCpf(), c.getEmail(), c.getTelefone(), c.getCelular()))
                .map(ClientApiController::view).forEach(result::add);
        if (!"PF".equalsIgnoreCase(person)) clientes.listarPj().stream()
                .filter(c -> matches(query, c.getRazaoSocial(), c.getCnpj(), c.getEmail(), c.getTelefone(), c.getCelular()))
                .map(ClientApiController::view).forEach(result::add);
        result.sort(Comparator.comparing(ClientView::name, String.CASE_INSENSITIVE_ORDER));
        return result;
    }

    @GetMapping("/{id}")
    public ClientView get(@PathVariable String id) {
        return view(find(id));
    }

    @PostMapping
    public ClientView create(@Valid @RequestBody ClientInput input) {
        ClienteModel client = from(input, null);
        service().salvar(client);
        return view(client);
    }

    @PutMapping("/{id}")
    public ClientView update(@PathVariable String id, @Valid @RequestBody ClientInput input) {
        ClienteModel existing = find(id);
        if ("PJ".equalsIgnoreCase(input.person()) != (existing instanceof ClientePjModel))
            throw new IllegalArgumentException("Não é possível trocar o tipo de pessoa de um cadastro existente.");
        ClienteModel client = from(input, parseId(id));
        client.setDataCadastro(existing.getDataCadastro());
        client.setUsuarioCadastro(existing.getUsuarioCadastro());
        service().salvar(client);
        return view(find(id));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR')")
    public Map<String, String> delete(@PathVariable String id) {
        Long numericId = parseId(id);
        boolean ownsProperty = imoveis.listar().stream().anyMatch(p -> p.getProprietario() != null
                && numericId.equals(p.getProprietario().getId()));
        if (ownsProperty) throw new IllegalArgumentException("Este cliente é proprietário de um imóvel e não pode ser excluído.");
        try (EntityManager em = JPAUtil.getEntityManager()) {
            em.getTransaction().begin();
            em.createQuery("UPDATE AgendaModel a SET a.cliente = null WHERE a.cliente.id = :id")
                    .setParameter("id", numericId).executeUpdate();
            ClienteModel client = em.find(ClienteModel.class, numericId);
            if (client == null) throw new IllegalArgumentException("Cliente não encontrado.");
            em.remove(client);
            em.getTransaction().commit();
        }
        return Map.of("message", "Cliente excluído.");
    }

    private ClienteModel find(String id) {
        ClienteModel client = clientes.buscarPorId(parseId(id));
        if (client == null) throw new IllegalArgumentException("Cliente não encontrado.");
        return client;
    }

    private ClienteService service() {
        return new ClienteService(clientes, SessaoUsuario::getUsuarioLogado, Clock.systemDefaultZone());
    }

    private static ClienteModel from(ClientInput input, Long id) {
        ClienteModel client;
        if ("PJ".equalsIgnoreCase(input.person())) {
            ClientePjModel pj = new ClientePjModel();
            pj.setRazaoSocial(input.name()); pj.setCnpj(input.document()); pj.setInscricaoEstadual(input.stateRegistration());
            pj.setNomeResponsavel(input.responsible()); client = pj;
        } else if ("PF".equalsIgnoreCase(input.person())) {
            ClientePfModel pf = new ClientePfModel();
            pf.setNome(input.name()); pf.setCpf(input.document()); pf.setRg(input.rg());
            pf.setDataNascimento(parseDate(input.birth())); client = pf;
        } else throw new IllegalArgumentException("Selecione pessoa física ou jurídica.");
        client.setId(id); client.setTelefone(input.phone()); client.setCelular(input.mobile()); client.setEmail(input.email());
        client.setCep(input.zip()); client.setRua(input.street()); client.setNumero(input.number());
        client.setComplemento(input.complement()); client.setBairro(input.district()); client.setCidade(input.city());
        client.setEstado(input.state()); client.setObservacoes(input.notes()); client.setPapeis(new LinkedHashSet<>(input.roles() == null ? List.of() : input.roles()));
        client.setAtivo(input.active() == null || input.active());
        return client;
    }

    private static ClientView view(ClienteModel client) {
        boolean pj = client instanceof ClientePjModel;
        String name = pj ? ((ClientePjModel) client).getRazaoSocial() : ((ClientePfModel) client).getNome();
        String document = pj ? ((ClientePjModel) client).getCnpj() : ((ClientePfModel) client).getCpf();
        return new ClientView("c" + client.getId(), pj ? "PJ" : "PF", name, document,
                client.getTelefone(), client.getCelular(), client.getEmail(), client.getCep(), client.getRua(),
                client.getNumero(), client.getComplemento(), client.getBairro(), client.getCidade(), client.getEstado(),
                client.getPapeis() == null ? List.of() : List.copyOf(client.getPapeis()), client.getObservacoes(),
                pj ? "" : date(((ClientePfModel) client).getDataNascimento()),
                pj ? ((ClientePjModel) client).getInscricaoEstadual() : "",
                pj ? ((ClientePjModel) client).getNomeResponsavel() : "",
                pj ? "" : ((ClientePfModel) client).getRg(),
                Boolean.TRUE.equals(client.getAtivo()),
                client.getDataCadastro() == null ? "" : client.getDataCadastro().toString(),
                client.getUsuarioCadastro() == null ? "" : "u" + client.getUsuarioCadastro().getId(),
                client.getUsuarioCadastro() == null ? "" : client.getUsuarioCadastro().getNome());
    }

    private static boolean matches(String query, String... fields) {
        if (query == null || query.isBlank()) return true;
        String q = query.trim().toLowerCase(Locale.ROOT);
        String digits = q.replaceAll("\\D", "");
        return Arrays.stream(fields).filter(Objects::nonNull).anyMatch(value ->
                value.toLowerCase(Locale.ROOT).contains(q) || !digits.isEmpty() && value.replaceAll("\\D", "").contains(digits));
    }

    private static Long parseId(String id) {
        String digits = id == null ? "" : id.replaceAll("\\D", "");
        if (digits.isEmpty()) throw new IllegalArgumentException("Identificador de cliente inválido.");
        return Long.parseLong(digits);
    }

    private static LocalDate parseDate(String date) {
        if (date == null || date.isBlank()) return null;
        return LocalDate.parse(date);
    }

    private static String date(LocalDate date) { return date == null ? "" : date.toString(); }

    public record ClientInput(String id, String person, String name, String document, String rg, String birth,
            String stateRegistration, String responsible, String email, String phone, String mobile,
            String zip, String street, String number, String complement, String district,
            String city, String state, List<String> roles, String notes, Boolean active) { }

    public record ClientView(String id, String person, String name, String document, String phone,
            String mobile, String email, String zip, String street, String number, String complement,
            String district, String city, String state, List<String> roles, String notes,
            String birth, String stateRegistration, String responsible, String rg, boolean active,
            String registrationDate, String creatorId, String creatorName) { }
}
