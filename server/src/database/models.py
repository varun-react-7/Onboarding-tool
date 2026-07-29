import uuid
from datetime import datetime
from sqlalchemy import Column, String, ForeignKey, DateTime, Boolean, Numeric, Integer, Table, Date
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from src.database.orm import Base

# ============================================================================
# ASSOCIATION TABLES (Many-to-Many Relationships)
# ============================================================================

user_roles = Table(
    'user_roles',
    Base.metadata,
    Column('user_id', UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
    Column('role_id', UUID(as_uuid=True), ForeignKey('roles.id', ondelete='CASCADE'), primary_key=True)
)

role_permissions = Table(
    'role_permissions',
    Base.metadata,
    Column('role_id', UUID(as_uuid=True), ForeignKey('roles.id', ondelete='CASCADE'), primary_key=True),
    Column('permission_id', UUID(as_uuid=True), ForeignKey('permissions.id', ondelete='CASCADE'), primary_key=True)
)

# ============================================================================
# CORE MODELS
# ============================================================================

class User(Base):
    __tablename__ = 'users'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, nullable=False)
    password_hash = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    roles = relationship("Role", secondary=user_roles, back_populates="users")
    artifacts = relationship("GeneratedArtifact", back_populates="user")
    pricing_models = relationship("PricingModel", back_populates="creator")
    clauses = relationship("ContractClause", back_populates="creator")
    contracts = relationship("Contract", back_populates="creator")


class Role(Base):
    __tablename__ = 'roles'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, unique=True, nullable=False)
    description = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    users = relationship("User", secondary=user_roles, back_populates="roles")
    permissions = relationship("Permission", secondary=role_permissions, back_populates="roles")


class Permission(Base):
    __tablename__ = 'permissions'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    slug = Column(String, unique=True, nullable=False)
    parent_id = Column(UUID(as_uuid=True), ForeignKey('permissions.id', ondelete='CASCADE'))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    roles = relationship("Role", secondary=role_permissions, back_populates="permissions")
    parent = relationship("Permission", remote_side=[id], backref="children")


class Client(Base):
    __tablename__ = 'clients'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    email = Column(String, nullable=False, default='unknown@placeholder.com')
    phone = Column(String, nullable=False, default='N/A')
    address = Column(String)
    company_website = Column(String)
    industry = Column(String)
    company_size = Column(String)
    country = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    projects = relationship("Project", back_populates="client", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="client", cascade="all, delete-orphan")
    manual_notes = relationship("ManualNote", back_populates="client", cascade="all, delete-orphan")
    artifacts = relationship("GeneratedArtifact", back_populates="client", cascade="all, delete-orphan")
    impact_analyses = relationship("RegenerationImpactAnalysis", back_populates="client", cascade="all, delete-orphan")
    validation_results = relationship("ValidationResult", back_populates="client", cascade="all, delete-orphan")
    contracts = relationship("Contract", back_populates="client", cascade="all, delete-orphan")


class PricingModel(Base):
    __tablename__ = 'pricing_models'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    model_type = Column(String, nullable=False)  # 'fixed'|'milestone'|'retainer'|'hourly'|'hybrid'
    currency = Column(String, default='INR')
    total_amount = Column(Numeric(15, 2))
    payment_schedule = Column(JSONB, default=list)
    hourly_rate = Column(Numeric(10, 2))
    monthly_retainer = Column(Numeric(12, 2))
    overage_rate = Column(Numeric(10, 2))
    tax_label = Column(String, default='GST')
    tax_rate = Column(Numeric(5, 2), default=18.0)
    late_payment_penalty_percent = Column(Numeric(5, 2), default=2.0)
    is_default = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    creator = relationship("User", back_populates="pricing_models")
    projects = relationship("Project", back_populates="pricing_model")
    contracts = relationship("Contract", back_populates="pricing_model")


class Project(Base):
    __tablename__ = 'projects'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'), nullable=False)
    pricing_model_id = Column(UUID(as_uuid=True), ForeignKey('pricing_models.id', ondelete='SET NULL'))
    name = Column(String, nullable=False)
    description = Column(String)
    status = Column(String, default='active')
    start_date = Column(Date)
    end_date = Column(Date)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    client = relationship("Client", back_populates="projects")
    pricing_model = relationship("PricingModel", back_populates="projects")
    documents = relationship("Document", back_populates="project", cascade="all, delete-orphan")
    manual_notes = relationship("ManualNote", back_populates="project", cascade="all, delete-orphan")
    artifacts = relationship("GeneratedArtifact", back_populates="project", cascade="all, delete-orphan")
    nodes = relationship("DocumentNode", back_populates="project", cascade="all, delete-orphan")
    transcript_analyses = relationship("TranscriptAnalysis", back_populates="project", cascade="all, delete-orphan")
    impact_analyses = relationship("RegenerationImpactAnalysis", back_populates="project", cascade="all, delete-orphan")
    validation_results = relationship("ValidationResult", back_populates="project", cascade="all, delete-orphan")
    contracts = relationship("Contract", back_populates="project", cascade="all, delete-orphan")


class Agent(Base):
    __tablename__ = 'ai_agents'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    model = Column(String, nullable=False)
    api_key = Column(String, nullable=False)
    input_token_cost_per_million = Column(Numeric(15, 6), default=0.0)
    output_token_cost_per_million = Column(Numeric(15, 6), default=0.0)
    description = Column(String)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    templates = relationship("DocumentTemplate", back_populates="agent")
    artifacts = relationship("GeneratedArtifact", back_populates="agent")
    validation_configs = relationship("ValidationConfig", back_populates="agent")
    validation_results = relationship("ValidationResult", back_populates="agent")


class SystemSetting(Base):
    __tablename__ = 'system_settings'

    key = Column(String, primary_key=True)
    value = Column(String, nullable=False)
    description = Column(String)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)


class SystemPrompt(Base):
    __tablename__ = 'system_prompts'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    purpose = Column(String(255), unique=True, nullable=False)
    label = Column(String(255), nullable=False)
    prompt = Column(String, nullable=False)
    description = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)


class FeatureFlag(Base):
    __tablename__ = 'feature_flags'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    key = Column(String, unique=True, nullable=False)
    label = Column(String, nullable=False)
    is_enabled = Column(Boolean, nullable=False, default=True)
    description = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)


class CallType(Base):
    __tablename__ = 'call_types'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, unique=True, nullable=False)
    description = Column(String)
    color = Column(String, default='#38bdf8')
    icon = Column(String, default='phone')
    is_active = Column(Boolean, default=True)
    display_order = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    parameters = relationship("CallTypeParameter", back_populates="call_type", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="call_type")
    transcript_analyses = relationship("TranscriptAnalysis", back_populates="call_type")


class CallTypeParameter(Base):
    __tablename__ = 'call_type_parameters'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    call_type_id = Column(UUID(as_uuid=True), ForeignKey('call_types.id', ondelete='CASCADE'), nullable=False)
    parameter_key = Column(String, nullable=False)
    label = Column(String, nullable=False)
    description = Column(String)
    prompt_fragment = Column(String, nullable=False)
    parameter_type = Column(String, default='evaluation')
    is_required = Column(Boolean, default=True)
    display_order = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    call_type = relationship("CallType", back_populates="parameters")


class DocumentTemplate(Base):
    __tablename__ = 'document_templates'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, unique=True, nullable=False)
    description = Column(String)
    prompt = Column(String, nullable=False)
    agent_id = Column(UUID(as_uuid=True), ForeignKey('ai_agents.id', ondelete='SET NULL'))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    agent = relationship("Agent", back_populates="templates")


class Document(Base):
    __tablename__ = 'documents'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'), nullable=False)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    name = Column(String, nullable=False)
    file_type = Column(String, nullable=False)
    storage_path = Column(String)
    category = Column(String)
    call_type_id = Column(UUID(as_uuid=True), ForeignKey('call_types.id', ondelete='SET NULL'))
    overall_rating = Column(String(10))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    client = relationship("Client", back_populates="documents")
    project = relationship("Project", back_populates="documents")
    call_type = relationship("CallType", back_populates="documents")
    nodes = relationship("DocumentNode", back_populates="document", cascade="all, delete-orphan")
    transcript_analyses = relationship("TranscriptAnalysis", back_populates="document", cascade="all, delete-orphan")
    impact_analyses = relationship("RegenerationImpactAnalysis", back_populates="document")


class ManualNote(Base):
    __tablename__ = 'manual_notes'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'), nullable=False)
    note_text = Column(String, nullable=False)
    file_path = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    project = relationship("Project", back_populates="manual_notes")
    client = relationship("Client", back_populates="manual_notes")


class GeneratedArtifact(Base):
    __tablename__ = 'generated_artifacts'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'), nullable=False)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=True)
    agent_id = Column(UUID(as_uuid=True), ForeignKey('ai_agents.id', ondelete='SET NULL'))
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'))
    artifact_type = Column(String, nullable=False)
    model = Column(String)
    status = Column(String, default='pending')
    prompt_tokens = Column(Integer, default=0)
    completion_tokens = Column(Integer, default=0)
    tokens_used = Column(Integer, default=0)
    total_tokens = Column(Integer, default=0)
    trace_id = Column(UUID(as_uuid=True))
    storage_path = Column(String)
    content = Column(String)
    validation_message = Column(String)
    validation_status = Column(String, default='pending')
    is_indexed = Column(Boolean, default=False)
    is_regeneration = Column(Boolean, default=False)
    hierarchical_map = Column(JSONB)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    client = relationship("Client", back_populates="artifacts")
    project = relationship("Project", back_populates="artifacts")
    agent = relationship("Agent", back_populates="artifacts")
    user = relationship("User", back_populates="artifacts")
    nodes = relationship("DocumentNode", back_populates="artifact", cascade="all, delete-orphan")
    validation_results = relationship("ValidationResult", back_populates="artifact", cascade="all, delete-orphan")


class DocumentNode(Base):
    __tablename__ = 'document_nodes'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    artifact_id = Column(UUID(as_uuid=True), ForeignKey('generated_artifacts.id', ondelete='CASCADE'))
    document_id = Column(UUID(as_uuid=True), ForeignKey('documents.id', ondelete='CASCADE'))
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    path = Column(String, nullable=False)  # ltree is represented as String in python
    level = Column(Integer, nullable=False)
    heading = Column(String, nullable=False)
    content = Column(String, nullable=False)
    summary = Column(String)
    feature_tags = Column(JSONB, default=list)
    document_type = Column(String)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    artifact = relationship("GeneratedArtifact", back_populates="nodes")
    document = relationship("Document", back_populates="nodes")
    project = relationship("Project", back_populates="nodes")


class TranscriptAnalysis(Base):
    __tablename__ = 'transcript_analysis'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id = Column(UUID(as_uuid=True), ForeignKey('documents.id', ondelete='CASCADE'), nullable=False)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    call_type_id = Column(UUID(as_uuid=True), ForeignKey('call_types.id', ondelete='SET NULL'))
    analysis_result = Column(JSONB, nullable=False, default=dict)
    raw_prompt = Column(String)
    model_used = Column(String)
    trace_id = Column(UUID(as_uuid=True))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    document = relationship("Document", back_populates="transcript_analyses")
    project = relationship("Project", back_populates="transcript_analyses")
    call_type = relationship("CallType", back_populates="transcript_analyses")


class RegenerationImpactAnalysis(Base):
    __tablename__ = 'regeneration_impact_analysis'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'))
    document_id = Column(UUID(as_uuid=True), ForeignKey('documents.id', ondelete='SET NULL'))
    trigger_type = Column(String, nullable=False, default='transcript')
    trigger_content = Column(String)
    impact_results = Column(JSONB, nullable=False, default=list)
    model_used = Column(String)
    trace_id = Column(UUID(as_uuid=True))
    status = Column(String, default='pending')
    user_decision = Column(String)
    decided_at = Column(DateTime(timezone=True))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    project = relationship("Project", back_populates="impact_analyses")
    client = relationship("Client", back_populates="impact_analyses")
    document = relationship("Document", back_populates="impact_analyses")


class ValidationConfig(Base):
    __tablename__ = 'validation_configs'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, unique=True, nullable=False)
    prompt = Column(String, nullable=False)
    agent_id = Column(UUID(as_uuid=True), ForeignKey('ai_agents.id', ondelete='SET NULL'))
    is_active = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    agent = relationship("Agent", back_populates="validation_configs")
    validation_results = relationship("ValidationResult", back_populates="config")


class ValidationResult(Base):
    __tablename__ = 'validation_results'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'))
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'))
    agent_id = Column(UUID(as_uuid=True), ForeignKey('ai_agents.id', ondelete='SET NULL'))
    artifact_id = Column(UUID(as_uuid=True), ForeignKey('generated_artifacts.id', ondelete='SET NULL'))
    config_id = Column(UUID(as_uuid=True), ForeignKey('validation_configs.id', ondelete='SET NULL'))
    artifact_type = Column(String)
    validation_message = Column(String)
    critique = Column(String)
    report = Column(JSONB)
    score = Column(Numeric(4, 2))
    is_consistent = Column(Boolean, default=False)
    status = Column(String, default='pending')
    prompt_tokens = Column(Integer, default=0)
    completion_tokens = Column(Integer, default=0)
    total_tokens = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationships
    client = relationship("Client", back_populates="validation_results")
    project = relationship("Project", back_populates="validation_results")
    agent = relationship("Agent", back_populates="validation_results")
    artifact = relationship("GeneratedArtifact", back_populates="validation_results")
    config = relationship("ValidationConfig", back_populates="validation_results")


class ContractClause(Base):
    __tablename__ = 'contract_clauses'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category = Column(String, nullable=False)
    title = Column(String, nullable=False)
    body = Column(String, nullable=False)
    is_required = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    display_order = Column(Integer, default=0)
    created_by = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)
    # Relationships
    creator = relationship("User", back_populates="clauses")


class Contract(Base):
    __tablename__ = 'contracts'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey('projects.id', ondelete='CASCADE'), nullable=False)
    client_id = Column(UUID(as_uuid=True), ForeignKey('clients.id', ondelete='CASCADE'), nullable=False)
    pricing_model_id = Column(UUID(as_uuid=True), ForeignKey('pricing_models.id', ondelete='SET NULL'))
    created_by = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='SET NULL'))
    contract_reference = Column(String, unique=True, nullable=False)
    status = Column(String, default='draft')  # 'draft'|'sent'|'under_review'|'signed'|'cancelled'
    contract_config = Column(JSONB)
    pricing_snapshot = Column(JSONB)
    client_snapshot = Column(JSONB)
    company_snapshot = Column(JSONB)
    ai_model_used = Column(String)
    prompt_tokens = Column(Integer, default=0)
    completion_tokens = Column(Integer, default=0)
    file_path = Column(String)
    sent_at = Column(DateTime(timezone=True))
    signed_at = Column(DateTime(timezone=True))
    cancelled_at = Column(DateTime(timezone=True))
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    project = relationship("Project", back_populates="contracts")
    client = relationship("Client", back_populates="contracts")
    pricing_model = relationship("PricingModel", back_populates="contracts")
    creator = relationship("User", back_populates="contracts")


class Job(Base):
    __tablename__ = 'jobs'

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    task_type = Column(String, nullable=False)
    payload = Column(JSONB, nullable=False)
    status = Column(String, nullable=False, default='pending')  # 'pending'|'processing'|'completed'|'failed'|'cancelled'
    result = Column(JSONB)
    error = Column(String)
    attempts = Column(Integer, default=0)
    max_attempts = Column(Integer, default=3)
    locked_at = Column(DateTime(timezone=True))
    started_at = Column(DateTime(timezone=True))
    completed_at = Column(DateTime(timezone=True))
    retry_after = Column(DateTime(timezone=True), default=datetime.utcnow)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)
