package br.com.singlebroker.api;

import dao.ClienteDao;
import dao.DocumentoDao;
import dao.FotoDao;
import dao.ImovelDao;
import jakarta.persistence.EntityManager;
import model.ClienteModel;
import model.DocumentoModel;
import model.FotoModel;
import model.ImovelModel;
import model.UsuarioModel;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import service.ImovelService;
import util.JPAUtil;
import util.SessaoUsuario;
import util.Validador;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.*;

@RestController
@RequestMapping("/api/properties")
@PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR','ASSISTENTE')")
public class PropertyApiController {
    private static final List<String> AMENITIES = List.of("Pátio", "Piscina", "Varanda", "Gradeado", "Murado",
            "Alarme", "Quiosque", "Portão eletrônico", "Elevador", "Portaria", "Porteiro", "Playground",
            "Salão de festas", "Brinquedoteca", "Quadra esportiva", "Churrasqueira", "Lavanderia", "Academia",
            "Espaço PET", "Coworking", "Câmeras");
    private final ImovelDao imoveis = new ImovelDao();
    private final ClienteDao clientes = new ClienteDao();
    private final FotoDao fotos = new FotoDao();
    private final DocumentoDao documentos = new DocumentoDao();

    @GetMapping
    public List<PropertyView> list() {
        return imoveis.listar().stream().map(this::view).toList();
    }

    @GetMapping("/search")
    public List<PropertyView> search(@RequestParam(defaultValue = "") String code,
            @RequestParam(defaultValue = "Todos") String status,
            @RequestParam(defaultValue = "Todas") String transaction,
            @RequestParam(defaultValue = "Todos") String type,
            @RequestParam(defaultValue = "Todas") String city,
            @RequestParam(defaultValue = "Todos") String district,
            @RequestParam(defaultValue = "") String min,
            @RequestParam(defaultValue = "") String max) {
        String normalizedCode = code.trim().replaceFirst("(?i)^SB-", "");
        String normalizedType = type == null || "Todos".equals(type) ? "Tipo" : type;
        String normalizedCity = city == null || "Todas".equals(city) ? "Cidade" : city;
        String normalizedDistrict = district == null || "Todos".equals(district) ? "Bairro" : district;
        return service().buscar(normalizedCode, status, transactionDb(transaction), normalizedType,
                normalizedCity, normalizedDistrict, min, max)
                .stream().map(this::view).toList();
    }

    @GetMapping("/{id}")
    public PropertyView get(@PathVariable String id) {
        return view(find(id));
    }

    @PostMapping
    public PropertyView create(@RequestBody PropertyInput input) {
        ImovelModel property = from(input, null);
        service().salvar(property);
        return view(find("p" + property.getId()));
    }

    @PutMapping("/{id}")
    public PropertyView update(@PathVariable String id, @RequestBody PropertyInput input) {
        ImovelModel current = find(id);
        ImovelModel property = from(input, parseId(id));
        property.setDataCadastro(current.getDataCadastro());
        property.setUsuarioCadastro(current.getUsuarioCadastro());
        property.setDataVenda(current.getDataVenda());
        service().salvar(property);
        return view(find(id));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR','CORRETOR')")
    public Map<String, String> delete(@PathVariable String id) {
        Long propertyId = parseId(id);
        List<FotoModel> propertyPhotos = fotos.listar(propertyId);
        List<DocumentoModel> propertyDocuments = documentos.listar(propertyId);
        fotos.salvar(propertyId, List.of(), propertyPhotos.stream().map(FotoModel::getId).toList());
        documentos.salvar(propertyId, List.of(), propertyDocuments.stream().map(DocumentoModel::getId).toList());
        try (EntityManager em = JPAUtil.getEntityManager()) {
            em.getTransaction().begin();
            em.createQuery("UPDATE AgendaModel a SET a.imovel = null WHERE a.imovel.id = :id")
                    .setParameter("id", propertyId).executeUpdate();
            ImovelModel property = em.find(ImovelModel.class, propertyId);
            if (property == null) throw new IllegalArgumentException("Imóvel não encontrado.");
            em.remove(property);
            em.getTransaction().commit();
        }
        return Map.of("message", "Imóvel excluído.");
    }

    private PropertyView view(ImovelModel p) {
        List<String> amenities = amenityNames(p);
        List<FotoModel> propertyPhotos = fotos.listar(p.getId());
        List<DocumentoModel> propertyDocuments = documentos.listar(p.getId());
        return new PropertyView("p" + p.getId(), "SB-" + String.format(Locale.ROOT, "%03d", p.getId()),
                p.getStatusImovel(), transactionUi(p.getTransacao()), p.getTipoImovel(), number(p.getValor()),
                number(p.getValorCondominio()), number(p.getValorIptu()), p.getCidade(), p.getEstado(), p.getBairro(),
                p.getCep(), p.getEndereco(), p.getNumero(), p.getComplemento(),
                p.getProprietario() == null ? "" : "c" + p.getProprietario().getId(), p.getResponsavel(),
                p.getDataEntrada(), p.getValidadeContrato(), p.getDormitorios(), p.getSuites(), p.getSalas(),
                p.getBanheiros(), p.getVagasGaragem(), decimal(p.getAreaTotal()), decimal(p.getAreaPrivativa()),
                decimal(p.getAreaTerreno()), p.getLavanderia(), p.getSacada(), p.getIdentificacaoGaragem(),
                p.getApresentacao(), p.getNegociacao(), p.getLinkVideoYoutube(),
                propertyPhotos.stream().map(FotoModel::getNome).toList(),
                propertyDocuments.stream().map(DocumentoModel::getNome).toList(), amenities,
                p.getDataCadastro() == null ? "" : p.getDataCadastro().toString(),
                p.getDataVenda() == null ? "" : p.getDataVenda().toString(),
                p.getUsuarioCadastro() == null ? "" : "u" + p.getUsuarioCadastro().getId(),
                p.getUsuarioCadastro() == null ? "" : p.getUsuarioCadastro().getNome(),
                propertyPhotos.stream().map(photo -> new PropertyAttachment(photo.getId(), photo.getNome(),
                        "/api/properties/p" + p.getId() + "/attachments/photos/" + photo.getId() + "/preview")).toList(),
                propertyDocuments.stream().map(document -> new PropertyAttachment(document.getId(), document.getNome(),
                        "/api/properties/p" + p.getId() + "/attachments/document/" + document.getId())).toList());
    }

    private ImovelModel from(PropertyInput input, Long id) {
        ImovelModel p = new ImovelModel();
        p.setId(id); p.setTipoImovel(input.type()); p.setStatusImovel(input.status());
        p.setTransacao(transactionDb(input.transaction())); p.setEndereco(input.street()); p.setNumero(input.number());
        p.setComplemento(input.complement()); p.setBairro(input.district()); p.setCidade(input.city());
        p.setEstado(input.state()); p.setCep(input.zip()); p.setResponsavel(input.responsible());
        p.setDataEntrada(input.entryDate()); p.setValidadeContrato(input.expiry());
        p.setValor(asString(input.price())); p.setValorCondominio(asString(input.condo()));
        p.setValorIptu(asString(input.iptu())); p.setValorAdministracao(asString(input.administration()));
        p.setDormitorios(input.bedrooms()); p.setSuites(input.suites()); p.setSalas(input.rooms());
        p.setBanheiros(input.bathrooms()); p.setVagasGaragem(input.garage());
        p.setAreaTotal(decimal(input.totalArea())); p.setAreaPrivativa(decimal(input.privateArea()));
        p.setAreaTerreno(decimal(input.landArea())); p.setLavanderia(input.laundry()); p.setSacada(input.balcony());
        p.setIdentificacaoGaragem(input.garageId()); p.setApresentacao(input.presentation());
        p.setNegociacao(input.negotiation()); p.setLinkVideoYoutube(input.video()); p.setAtivo(!"Inativo".equals(input.status()));
        ClienteModel owner = input.owner() == null || input.owner().isBlank() ? null : clientes.buscarPorId(parseClientId(input.owner()));
        p.setProprietario(owner);
        applyAmenities(p, input.amenities() == null ? List.of() : input.amenities());
        return p;
    }

    private ImovelModel find(String id) {
        try (EntityManager em = JPAUtil.getEntityManager()) {
            ImovelModel property = em.createQuery("SELECT p FROM ImovelModel p LEFT JOIN FETCH p.proprietario LEFT JOIN FETCH p.usuarioCadastro WHERE p.id = :id", ImovelModel.class)
                    .setParameter("id", parseId(id)).getResultStream().findFirst().orElse(null);
            if (property == null) throw new IllegalArgumentException("Imóvel não encontrado.");
            return property;
        }
    }

    private ImovelService service() {
        return new ImovelService(imoveis, clientes, SessaoUsuario::getUsuarioLogado, Clock.systemDefaultZone());
    }

    private static void applyAmenities(ImovelModel p, List<String> a) {
        p.setPatio(a.contains("Pátio")); p.setVaranda(a.contains("Varanda")); p.setGradeado(a.contains("Gradeado"));
        p.setMurado(a.contains("Murado")); p.setAlarme(a.contains("Alarme")); p.setCanil(false);
        p.setPortao(a.contains("Portão eletrônico")); p.setPiscinaCasa(a.contains("Piscina") && "Casa".equals(p.getTipoImovel()));
        p.setPiscinaCond(a.contains("Piscina") && !"Casa".equals(p.getTipoImovel()));
        p.setQuiosqueCasa(a.contains("Quiosque") && "Casa".equals(p.getTipoImovel()));
        p.setQuiosqueCond(a.contains("Quiosque") && !"Casa".equals(p.getTipoImovel()));
        p.setElevador(a.contains("Elevador")); p.setPortaria(a.contains("Portaria")); p.setPorteiro(a.contains("Porteiro"));
        p.setPlayground(a.contains("Playground")); p.setSalaoFestas(a.contains("Salão de festas"));
        p.setBrinquedoteca(a.contains("Brinquedoteca")); p.setQuadraEsportes(a.contains("Quadra esportiva"));
        p.setChurrasqueira(a.contains("Churrasqueira")); p.setLavanderiaCond(a.contains("Lavanderia"));
        p.setAcademia(a.contains("Academia")); p.setEspacoPet(a.contains("Espaço PET"));
        p.setCoworking(a.contains("Coworking")); p.setCameras(a.contains("Câmeras"));
    }

    private static List<String> amenityNames(ImovelModel p) {
        Map<String, Boolean> values = new LinkedHashMap<>();
        values.put("Pátio", p.getPatio()); values.put("Piscina", truth(p.getPiscinaCasa()) || truth(p.getPiscinaCond()));
        values.put("Varanda", p.getVaranda()); values.put("Gradeado", p.getGradeado()); values.put("Murado", p.getMurado());
        values.put("Alarme", p.getAlarme()); values.put("Quiosque", truth(p.getQuiosqueCasa()) || truth(p.getQuiosqueCond()));
        values.put("Portão eletrônico", p.getPortao()); values.put("Elevador", p.getElevador()); values.put("Portaria", p.getPortaria());
        values.put("Porteiro", p.getPorteiro()); values.put("Playground", p.getPlayground()); values.put("Salão de festas", p.getSalaoFestas());
        values.put("Brinquedoteca", p.getBrinquedoteca()); values.put("Quadra esportiva", p.getQuadraEsportes());
        values.put("Churrasqueira", p.getChurrasqueira()); values.put("Lavanderia", p.getLavanderiaCond());
        values.put("Academia", p.getAcademia()); values.put("Espaço PET", p.getEspacoPet()); values.put("Coworking", p.getCoworking());
        values.put("Câmeras", p.getCameras());
        return values.entrySet().stream().filter(e -> truth(e.getValue())).map(Map.Entry::getKey).toList();
    }

    private static boolean truth(Boolean value) { return Boolean.TRUE.equals(value); }
    private static String transactionDb(String value) {
        if (value == null || value.isBlank() || "Todas".equals(value)) return "Transação";
        return "Aluguel".equals(value) ? "Locação" : value;
    }
    private static String transactionUi(String value) { return "Locação".equals(value) ? "Aluguel" : value; }
    private static Long parseId(String id) { return parseNumericId(id, "imóvel"); }
    private static Long parseClientId(String id) { return parseNumericId(id, "cliente"); }
    private static Long parseNumericId(String id, String label) {
        String digits = id == null ? "" : id.replaceAll("\\D", "");
        if (digits.isEmpty()) throw new IllegalArgumentException("Identificador de " + label + " inválido.");
        return Long.parseLong(digits);
    }
    private static BigDecimal decimal(Number value) { return value == null ? null : BigDecimal.valueOf(value.doubleValue()); }
    private static double number(String value) {
        BigDecimal n = Validador.decimal(value, "valor");
        return n == null ? 0 : n.doubleValue();
    }
    private static double decimal(BigDecimal value) { return value == null ? 0 : value.doubleValue(); }
    private static String asString(Number value) { return value == null ? "0" : value.toString(); }

    public record PropertyInput(String id, String code, String type, String status, String transaction, String street, String number,
            String complement, String district, String city, String state, String zip, String owner,
            String responsible, String entryDate, String expiry, Number price, Number administration,
            Number condo, Number iptu, Integer bedrooms, Integer suites, Integer rooms, Integer bathrooms,
            Integer garage, Number totalArea, Number privateArea, Number landArea, Integer laundry,
            Integer balcony, String garageId, String presentation, String negotiation, String video,
            List<String> amenities) { }

    public record PropertyView(String id, String code, String status, String transaction, String type,
            double price, double condo, double iptu, String city, String state, String district, String zip,
            String street, String number, String complement, String owner, String responsible, String entryDate,
            String expiry, Integer bedrooms, Integer suites, Integer rooms, Integer bathrooms, Integer garage,
            double totalArea, double privateArea, double landArea, Integer laundry, Integer balcony,
            String garageId, String presentation, String negotiation, String video, List<String> photos,
            List<String> documents, List<String> amenities, String registrationDate, String saleDate,
            String creatorId, String creatorName, List<PropertyAttachment> photoAttachments,
            List<PropertyAttachment> documentAttachments) { }
    public record PropertyAttachment(Long id, String name, String url) { }
}
