"""Contratos compartilhados da demo.

IDs técnicos são UUIDs gerados pelo servidor. Códigos de operador têm cinco
letras ASCII maiúsculas; códigos de pessoa são CODIGO-SEQUENCIA, com no mínimo
três dígitos. Sequências são positivas, crescentes por operador e nunca
reutilizadas; sua alocação atômica e a verificação de disponibilidade do código
de operador cabem ao repositório. Nome de operador é declarado, não autenticado.

POST /api/submissions usará multipart/form-data: um campo textual `payload`
com JSON de InitialSubmission, zero ou mais partes `attachments` e cabeçalho
Idempotency-Key. A chave identifica uma intenção de envio, globalmente dentro
da instalação, não uma pessoa: clientes a mantêm após resultado desconhecido
e criam outra para um novo envio. O servidor valida o payload antes de gravar.
Mesmo identificador e conteúdo retornam o resultado original; conteúdo diferente
gera 409. Em processamento, uma tentativa concorrente responde 409 com código
submission_in_progress e pode ser repetida com a mesma chave. Os casos concluído,
pendente e falho devem ser distinguidos de modo durável; nenhuma resposta de
sucesso antecede a conclusão verificável, inclusive dos anexos.

A identidade do conteúdo é SHA-256 de JSON UTF-8 canônico (chaves ordenadas,
sem espaços, ensure_ascii=False) de um objeto com `payload` igual ao modelo
validado serializado em modo JSON e `attachments` igual à lista ordenada de
objetos {name, content_type, size, sha256}. Os hashes são dos bytes originais,
nomes e tipos são exatamente os recebidos, e o servidor os calcula. A ordem
das partes importa. Dados omitidos e seus valores padrão equivalem após validação;
arrays conservam sua ordem. O servidor rejeita chaves JSON duplicadas e campos
extras. Os originais são recebidos por streaming: até cinco anexos, 20 MiB
cada e 50 MiB por requisição, além de payload de até 64 KiB. São aceitos
JPEG, PNG, WAV, MP4 e PDF com extensão, tipo e conteúdo correspondentes.
Imagens limitadas a 25 milhões de pixels, áudio e vídeo a 120 segundos,
vídeo a 1920x1080 pixels e PDF a 200 páginas não criptografadas. Outras
restrições de decodificação estão em attachments.py. O armazenamento usa
hard links na mesma pasta central; sistemas sem suporte retornam falha.
GET /api/attachments/{id} entrega o original como download inerte; os
metadados e seus estados constam em GET /api/people/{id}.

Edições usam expected_revision obrigatória. A verificação e o incremento de
revisão, o histórico e a alteração devem ocorrer atomicamente no armazenamento;
revisão divergente retorna 409 revision_conflict, sem alteração. Entrada inválida
retorna 422; recurso inexistente 404; indisponibilidade 503 sem detalhes internos.
O armazenamento serializa operações na conexão proprietária do Relate.
"""

import hashlib
import json
import re
import unicodedata
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, StrictInt, field_validator, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)


Text = Annotated[str, Field(min_length=1, max_length=500)]
ShortText = Annotated[str, Field(min_length=1, max_length=100)]
OperatorCode = Annotated[str, Field(pattern=r"^[A-Z]{5}$")]
PersonCode = Annotated[str, Field(pattern=r"^[A-Z]{5}-(?:[0-9]{3}|[1-9][0-9]{3,})$")]
Revision = Annotated[StrictInt, Field(ge=1)]
AgeValue = Annotated[StrictInt, Field(ge=0, le=130)]
IdempotencyKey = Annotated[str, Field(min_length=16, max_length=128, pattern=r"^[A-Za-z0-9._~-]+$")]


class Age(Contract):
    """Limite 0–130 é uma escolha de validação da demo, não inferência de idade."""
    informed: AgeValue | None = None
    estimated_min: AgeValue | None = None
    estimated_max: AgeValue | None = None

    @model_validator(mode="after")
    def check_age(self):
        if self.informed is not None:
            if self.estimated_min is not None or self.estimated_max is not None:
                raise ValueError("Informe idade ou faixa estimada, não ambas")
        elif self.estimated_min is None or self.estimated_max is None:
            raise ValueError("Informe uma idade ou os dois limites da faixa")
        elif self.estimated_min > self.estimated_max:
            raise ValueError("A faixa de idade está invertida")
        return self

    @property
    def display(self) -> str:
        if self.informed is not None:
            return f"{self.informed:02d}A"
        return f"{self.estimated_min:02d}A{self.estimated_max:02d}"


def _clean_label(value: str) -> str:
    if "|" in value or any(unicodedata.category(c).startswith("C") for c in value):
        raise ValueError("Texto não pode conter barras verticais ou caracteres de controle")
    return value


def _tokens(value: str) -> str:
    return "_".join(re.findall(r"[^\W_]+", value.upper(), flags=re.UNICODE))


class InitialPerson(Contract):
    name: ShortText | None = None
    characteristics: tuple[ShortText, ...] = Field(default=(), max_length=3)
    age: Age
    description: Text | None = None
    ethnicity: ShortText | None = None  # somente quando informada, jamais inferida

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if value is not None:
            _clean_label(value)
            if value.upper().startswith(("NI_", "I_")):
                raise ValueError("Prefixos NI_ e I_ são reservados à apresentação")
        return value

    @field_validator("characteristics")
    @classmethod
    def validate_characteristics(cls, values):
        for value in values:
            _clean_label(value)
            if not _tokens(value):
                raise ValueError("Característica precisa conter letras ou números")
        return values

    @model_validator(mode="after")
    def require_name_or_characteristics(self):
        if self.name is None and not self.characteristics:
            raise ValueError("Pessoa sem nome precisa de característica útil")
        return self

    @property
    def initial_label(self) -> str:
        return self.name if self.name is not None else "NI_" + "_".join(map(_tokens, self.characteristics))


class Source(Contract):
    """A fonte é opcional e não equivale à confirmação do conteúdo."""
    supplied_by: ShortText | None = None
    classification: ShortText | None = None
    note: Text | None = None

    @model_validator(mode="after")
    def not_empty(self):
        if not any((self.supplied_by, self.classification, self.note)):
            raise ValueError("Informe ao menos um dado da fonte")
        return self


class OperatorCreate(Contract):
    declared_name: ShortText
    role: ShortText | None = None
    location: ShortText | None = None
    email: Annotated[str, Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")] | None = None
    phone: Annotated[str, Field(min_length=3, max_length=30, pattern=r"^[+0-9 ()-]+$")] | None = None


class Operator(Contract):
    id: UUID
    code: OperatorCode
    declared_name: ShortText
    revision: Revision = 1
    role: ShortText | None = None
    location: ShortText | None = None
    email: Annotated[str, Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")] | None = None
    phone: Annotated[str, Field(min_length=3, max_length=30, pattern=r"^[+0-9 ()-]+$")] | None = None
    created_at: AwareDatetime | None = None


class LocationInput(Contract):
    description: ShortText
    kind: Literal["tent", "aid_post", "hospital", "shelter", "school", "residence", "rescue_area", "other"] = "other"
    operational_role: Literal["care", "intake", "shelter", "rescue", "registration", "other"] | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @model_validator(mode="after")
    def coordinate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude e longitude devem ser informadas juntas")
        return self


class Location(LocationInput):
    id: UUID
    revision: Revision = 1
    is_catalog: bool = False


class MapAnchorInput(Contract):
    """Imagem normalizada: x e y são frações do quadro, independentes de zoom e camada."""
    x: float = Field(ge=0, le=1, allow_inf_nan=False)
    y: float = Field(ge=0, le=1, allow_inf_nan=False)


class MapAnchorItem(MapAnchorInput):
    site_id: UUID


class MapAnchorBatch(Contract):
    items: list[MapAnchorItem] = Field(min_length=1, max_length=10000)

    @model_validator(mode="after")
    def unique_sites(self):
        ids = [item.site_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Pontos de atendimento duplicados")
        return self


class SupplyInput(Contract):
    item: ShortText
    quantity: Annotated[float, Field(gt=0, allow_inf_nan=False)]
    unit: Literal["un", "kg", "L", "caixa", "kit", "pacote"]
    location: ShortText


    location_id: UUID | None = None
    requested: bool = False


class Supply(SupplyInput):
    id: UUID
    created_at: AwareDatetime


class Measurement(Contract):
    minimum: float = Field(gt=0, le=500)
    maximum: float = Field(gt=0, le=500)

    @model_validator(mode="after")
    def ordered(self):
        if self.minimum > self.maximum:
            raise ValueError("Faixa de medida invertida")
        return self


class ObservedTraits(Contract):
    sex: Literal["female", "male", "intersex", "other", "unknown"] | None = None
    gender: ShortText | None = None
    hair: ShortText | None = None
    eyes: ShortText | None = None
    glass: StrictBool | None = None
    build: ShortText | None = None
    clothing: ShortText | None = None
    height_cm: Measurement | None = None
    weight_kg: Measurement | None = None


class RecordInput(Contract):
    content: Text
    occurred_at: AwareDatetime | None = None
    time_precision: Literal["exact", "approximate", "unknown"] = "unknown"
    location: LocationInput | None = None
    location_id: UUID | None = None
    location_context: ShortText | None = None
    traits: ObservedTraits | None = None
    source: Source | None = None

    @model_validator(mode="after")
    def validate_context(self):
        if (self.occurred_at is None) != (self.time_precision == "unknown"):
            raise ValueError("Precisão deve corresponder ao horário informado")
        if self.location is not None and self.location_id is not None:
            raise ValueError("Informe um local novo ou um local existente, não ambos")
        if self.location_context is not None and self.location is None and self.location_id is None:
            raise ValueError("Contexto de local exige um local")
        return self


class Record(Contract):
    id: UUID
    person_id: UUID
    operator_id: UUID
    submission_id: UUID
    content: Text
    occurred_at: AwareDatetime | None = None
    time_precision: Literal["exact", "approximate", "unknown"] = "unknown"
    received_at: AwareDatetime
    location_id: UUID | None = None
    location_context: ShortText | None = None
    traits: ObservedTraits | None = None
    source: Source | None = None
    corrects_record_id: UUID | None = None
    revision: Revision = 1

    @model_validator(mode="after")
    def validate_context(self):
        if (self.occurred_at is None) != (self.time_precision == "unknown"):
            raise ValueError("Precisão deve corresponder ao horário informado")
        if self.location_context is not None and self.location_id is None:
            raise ValueError("Contexto de local exige um local")
        return self


ActionType = Literal[
    "MISSING_REPORTED", "SIGHTED", "RESCUED", "IDENTIFIED",
    "CARE_STARTED", "CARE_ENDED", "INTAKE_STARTED", "INTAKE_ENDED",
    "HOMELESS_REPORTED", "HOUSING_RESTORED", "DISCHARGED",
    "TRANSFERRED", "ARRIVED", "DEATH_REPORTED", "SEARCH_CLOSED",
]

SituationCode = Literal["CARE", "INTA", "HOME", "UNID", "MISS", "DISC", "DECE"]


class ActionInput(Contract):
    type: ActionType
    occurred_at: AwareDatetime | None = None
    time_precision: Literal["exact", "approximate", "unknown"] = "unknown"
    source: Source
    performed_by: UUID | None = None
    accompanied_by: tuple[UUID, ...] = ()
    location_id: UUID | None = None
    origin_location_id: UUID | None = None
    destination_location_id: UUID | None = None
    related_action_id: UUID | None = None
    description: ShortText | None = None

    @model_validator(mode="after")
    def validate_action(self):
        if (self.occurred_at is None) != (self.time_precision == "unknown"):
            raise ValueError("Precisão deve corresponder ao horário informado")
        if len(set(self.accompanied_by)) != len(self.accompanied_by):
            raise ValueError("Participantes acompanhantes duplicados")
        if self.type == "TRANSFERRED":
            if self.origin_location_id is None or self.destination_location_id is None:
                raise ValueError("Transferência exige origem e destino previsto")
            if self.location_id is not None:
                raise ValueError("Transferência usa origem e destino, não um local único")
            if self.origin_location_id == self.destination_location_id:
                raise ValueError("Origem e destino da transferência devem ser diferentes")
        elif self.origin_location_id is not None or self.destination_location_id is not None:
            raise ValueError("Origem e destino são exclusivos de uma transferência")
        if self.type == "ARRIVED" and self.location_id is None:
            raise ValueError("Chegada exige o local de destino")
        if self.type in ("CARE_ENDED", "INTAKE_ENDED", "HOUSING_RESTORED",
                         "DISCHARGED", "ARRIVED", "SEARCH_CLOSED") and self.related_action_id is None:
            raise ValueError("Esta ação exige vínculo explícito com a ação que encerra ou atualiza")
        if self.type not in ("CARE_ENDED", "INTAKE_ENDED", "HOUSING_RESTORED",
                             "DISCHARGED", "ARRIVED", "SEARCH_CLOSED") and self.related_action_id is not None:
            raise ValueError("Vínculo de encerramento não se aplica a esta ação")
        return self


class PersonActionInput(Contract):
    operator_id: UUID
    action: ActionInput


class Action(Contract):
    id: UUID
    person_id: UUID
    type: ActionType
    occurred_at: AwareDatetime | None = None
    time_precision: Literal["exact", "approximate", "unknown"] = "unknown"
    received_at: AwareDatetime
    recorded_by: UUID
    performed_by: UUID | None = None
    accompanied_by: tuple[UUID, ...] = ()
    source: Source
    location_id: UUID | None = None
    origin_location_id: UUID | None = None
    destination_location_id: UUID | None = None
    related_action_id: UUID | None = None
    description: ShortText | None = None
    confirmation: Literal["reported", "confirmed", "contested", "retracted"] = "reported"
    revision: Revision = 1


class ActionDecisionInput(Contract):
    expected_revision: Revision
    status: Literal["confirmed", "contested", "retracted"]
    reason: Text
    source: Source
    operator_id: UUID


class ActionDecision(Contract):
    id: UUID
    action_id: UUID
    revision: Revision
    status: Literal["confirmed", "contested", "retracted"]
    reason: Text
    source: Source
    operator_id: UUID
    decided_at: AwareDatetime


class Situation(Contract):
    code: SituationCode
    state: Literal["reported", "confirmed", "contested", "unknown"]
    action_id: UUID | None = None
    occurred_at: AwareDatetime | None = None
    received_at: AwareDatetime | None = None
    source: Source | None = None


class Identification(Contract):
    name: ShortText
    identified_at: AwareDatetime
    source: Source
    operator_id: UUID

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        return InitialPerson(name=value, age=Age(informed=0)).name


class AgeChange(Contract):
    previous: Age
    current: Age
    changed_at: AwareDatetime
    source: Source
    operator_id: UUID


class PersonCorrection(Contract):
    """Correção declarada, mantida junto com sua origem e momento."""
    field: Literal["name", "description", "ethnicity", "characteristics", "age"]
    value: Text | tuple[ShortText, ...] | Age | None
    changed_at: AwareDatetime
    source: Source
    operator_id: UUID

    @model_validator(mode="after")
    def validate_value(self):
        if self.field == "age":
            if not isinstance(self.value, Age):
                raise ValueError("Informe idade ou faixa")
        elif self.field == "characteristics":
            if not isinstance(self.value, tuple) or not 1 <= len(self.value) <= 3:
                raise ValueError("Informe de uma a três características")
            InitialPerson(characteristics=self.value, age=Age(informed=0))
        elif self.field == "name":
            if not isinstance(self.value, str):
                raise ValueError("Informe o nome corrigido")
            InitialPerson(name=self.value, age=Age(informed=0))
        elif self.value is not None and not isinstance(self.value, str):
            raise ValueError("Informe texto ou null")
        elif self.field == "ethnicity" and self.value is not None and len(self.value) > 100:
            raise ValueError("Etnia informada deve ter até 100 caracteres")
        return self


class Person(Contract):
    id: UUID
    code: PersonCode
    image_filename: Annotated[str, Field(pattern=r"^[a-z0-9-]+_[a-z0-9_]+\.png$", max_length=100)] | None = None
    operator_id: UUID
    sequence: Annotated[StrictInt, Field(ge=1)]
    initial: InitialPerson
    current_age: Age
    identification: Identification | None = None
    age_history: tuple[AgeChange, ...] = ()
    corrections: tuple[PersonCorrection, ...] = ()
    revision: Revision = 1

    @model_validator(mode="after")
    def validate_identity(self):
        if self.code.rsplit("-", 1)[1] != f"{self.sequence:03d}":
            raise ValueError("Código e sequência não correspondem")
        if self.initial.name is not None and self.identification is not None:
            raise ValueError("Identificação posterior exige cadastro inicial sem nome")
        age = self.initial.age
        for change in self.age_history:
            if change.previous != age or change.current == age:
                raise ValueError("Histórico de idades inconsistente")
            age = change.current
        if age != self.current_age:
            raise ValueError("Idade atual não corresponde ao histórico")
        return self

    @property
    def display_name(self) -> str:
        name = self.identification.name if self.identification else self.initial.name
        characteristics = self.initial.characteristics
        for correction in self.corrections:
            if correction.field == "name":
                name = correction.value
            elif correction.field == "characteristics":
                characteristics = correction.value
        if name is not None:
            return ("I_" if self.identification else "") + name
        return "NI_" + "_".join(map(_tokens, characteristics))

    @property
    def reference(self) -> str:
        return f"{self.code} | {self.display_name} | {self.current_age.display}"


class InitialSubmission(Contract):
    """Um envio inicial inclui exatamente uma pessoa e um acontecimento."""
    operator_id: UUID
    person: InitialPerson
    record: RecordInput
    action: ActionInput | None = None


class ExistingPersonRecord(Contract):
    """Um novo relato é independente e aponta para um cadastro existente."""
    operator_id: UUID
    record: RecordInput
    action: ActionInput | None = None
    corrects_record_id: UUID | None = None

    @model_validator(mode="after")
    def correction_requires_source(self):
        if self.corrects_record_id is not None and self.record.source is None:
            raise ValueError("Correção de acontecimento exige fonte")
        return self


class Submission(Contract):
    id: UUID
    operator_id: UUID
    person_id: UUID
    record_id: UUID
    received_at: AwareDatetime
    status: Literal["pending", "completed", "failed"]


class Attachment(Contract):
    id: UUID
    submission_id: UUID
    person_id: UUID
    record_id: UUID
    original_name: ShortText
    stored_name: ShortText
    content_type: ShortText
    size: Annotated[StrictInt, Field(ge=0)]
    sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    status: Literal["pending", "completed", "failed"]


class AttachmentFingerprint(Contract):
    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=False)
    name: str
    content_type: str
    size: Annotated[StrictInt, Field(ge=0)]
    sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


def submission_payload(payload: InitialSubmission | ExistingPersonRecord):
    data = payload.model_dump(mode="json")
    if payload.record.traits is None:
        # Envios antigos conservam a impressão digital ao serem repetidos.
        data["record"].pop("traits")
    return data


def submission_fingerprint(payload: InitialSubmission, attachments: tuple[AttachmentFingerprint, ...] = ()) -> str:
    value = {"payload": submission_payload(payload),
             "attachments": [part.model_dump(mode="json") for part in attachments]}
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


class RevisionRequest(Contract):
    expected_revision: Revision


class IdentifyPerson(RevisionRequest):
    identification: Identification
    age: Age | None = None


class CorrectPerson(RevisionRequest):
    correction: PersonCorrection


class SubmissionKey(Contract):
    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=False)
    key: IdempotencyKey


def parse_submission_payload(payload: str) -> InitialSubmission:
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Chave JSON duplicada")
            result[key] = value
        return result

    def reject_constant(value):
        raise ValueError(f"Constante JSON inválida: {value}")

    return InitialSubmission.model_validate(json.loads(payload, object_pairs_hook=unique_object,
                                                        parse_constant=reject_constant))


def identify_person(person: Person, request: IdentifyPerson) -> Person:
    """Calcula a transição; o repositório deve verificar e gravar atomicamente."""
    if person.revision != request.expected_revision:
        raise ValueError("revision_conflict")
    if person.initial.name is not None or person.identification is not None:
        raise ValueError("person_already_identified")
    age = request.age or person.current_age
    history = person.age_history
    if age != person.current_age:
        history += (AgeChange(previous=person.current_age, current=age,
                              changed_at=request.identification.identified_at,
                              source=request.identification.source,
                              operator_id=request.identification.operator_id),)
    data = person.model_dump()
    data.update(identification=request.identification, current_age=age,
                age_history=history, revision=person.revision + 1)
    return Person.model_validate(data)
