# SingleBroker Web — Etapa 9

CRM imobiliário web em Java 24, Spring Boot, Spring MVC/REST, Hibernate/JPA, MySQL e interface HTML/CSS/JavaScript. O front-end fica em `frontend/` e o Maven o publica junto da aplicação.

## Requisitos

- JDK 24
- Apache NetBeans com suporte a Maven
- MySQL 8 ou superior

## Configuração local

Na raiz do projeto, crie ou ajuste `singlebroker.local.properties`:

```properties
db.url=jdbc:mysql://localhost:3306/singlebrokerdb?useSSL=false&serverTimezone=America/Sao_Paulo
db.user=root
db.password=sua_senha
db.ddl=update
```

Crie o banco `singlebrokerdb` no MySQL antes de iniciar. O arquivo de configuração está no `.gitignore` e não deve ser versionado.

O arquivo `.singlebroker-data.key` protege dados pessoais e anexos. Preserve a chave que já corresponde ao seu banco. Ela também não deve ser enviada ao GitHub; em outra cópia do projeto, será necessário transferi-la com segurança para ler os dados que já foram criptografados.

## Executar

Abra esta pasta como projeto Maven no NetBeans e escolha **Executar Projeto**. A ação do NetBeans está configurada para iniciar o Spring Boot. Pelo terminal, use:

```bash
mvn spring-boot:run
```

Acesse `http://localhost:8080`. Se o banco ainda não tiver usuários, a tela inicial permitirá criar o primeiro administrador. Se já houver usuários, entre com uma conta cadastrada.

## Executar o JAR

Gere o pacote executável com `mvn clean package`. Na pasta raiz do projeto, inicie-o com:

```bash
java -jar target/singlebroker-web-1.0.0-SNAPSHOT.jar
```

Mantenha `singlebroker.local.properties` e `.singlebroker-data.key` na pasta raiz. O JAR exige JDK 24 e conexão com o MySQL configurado.

## Funções integradas

- Autenticação por sessão, senha com hash PBKDF2, proteção CSRF e permissões por perfil.
- Cadastro, edição, consulta, filtros e exclusão de imóveis e clientes PF/PJ.
- Agenda com atividades associadas a cliente e imóvel.
- Foto do perfil e anexos de imóveis armazenados no MySQL.
- Gestão de usuários e redefinição de senha pelo administrador.
- Criativos, ficha do imóvel e relatórios a partir dos dados carregados do banco.
- Backup SQL diário e geração manual. A chave `.key` deve ser mantida junto do SQL para restauração; a restauração é feita pelo MySQL Workbench.

Assistentes podem consultar e cadastrar/editar imóveis e clientes. A administração de usuários e backups fica restrita ao administrador.
