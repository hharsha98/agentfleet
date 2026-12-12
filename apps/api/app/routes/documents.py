import time
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, StringConstraints
from typing import Annotated
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.db import get_session
from app.models import Document, User
from app.ownership import is_mutable, is_visible, visibility_clause
from app.ratelimit import limiter, upload_limit
from app.services.ingest import ingest_document
from app.tools import query_document_chunks

router = APIRouter()

MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # same reasoning as the chat input cap


@router.post("", status_code=201)
@limiter.limit(upload_limit)
async def upload_document(
    request: Request,
    file: UploadFile,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=422, detail="Empty file")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 5 MB)")
    try:
        document, chunk_count = await ingest_document(
            session,
            filename=file.filename or "unnamed",
            mime=file.content_type or "application/octet-stream",
            data=data,
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"id": str(document.id), "filename": document.filename, "chunks": chunk_count}


@router.get("")
async def list_documents(
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible = visibility_clause(Document, user)
    total = (
        await session.execute(select(func.count()).select_from(Document).where(visible))
    ).scalar_one()
    documents = (
        (
            await session.execute(
                select(Document)
                .where(visible)
                .order_by(Document.created_at.desc(), Document.id)
                .offset(offset)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    response.headers["X-Total-Count"] = str(total)
    return [
        {
            "id": str(d.id),
            "filename": d.filename,
            "size_bytes": d.size_bytes,
            "status": d.status,
            "created_at": d.created_at.isoformat(),
        }
        for d in documents
    ]


class DocumentSearch(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    k: int = Field(default=5, ge=1, le=10)


@router.post("/search")
@limiter.limit(upload_limit)
async def search_documents_route(
    request: Request,
    payload: DocumentSearch,
    user: User = Depends(current_user),
) -> dict:
    """Exactly what an agent's search_documents tool call would get for this
    query: same ownership scope and relevance filter (shared query code)."""
    started = time.monotonic()
    rows, _any = await query_document_chunks(payload.query, payload.k, user.id)
    results = [
        {
            "document_id": str(document_id),
            "filename": filename,
            "chunk_index": ordinal,
            "text": text[:400],
            "score": round(min(1.0, max(0.0, 1 - dist)), 3),
        }
        for text, ordinal, filename, dist, document_id in rows
    ]
    results.sort(key=lambda r: r["score"], reverse=True)
    return {"results": results, "took_ms": round((time.monotonic() - started) * 1000)}


@router.delete("/{document_id}", status_code=204)
async def delete_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> Response:
    document = await session.get(Document, document_id)
    if document is None or not is_visible(document, user) or not is_mutable(document, user):
        raise HTTPException(status_code=404, detail="Document not found")
    await session.delete(document)
    await session.commit()
    return Response(status_code=204)
