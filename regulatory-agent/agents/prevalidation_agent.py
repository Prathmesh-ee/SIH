import json
import os
from typing import Any, Dict, List, TypedDict

from fastapi import APIRouter, HTTPException
from langgraph.graph import END, StateGraph
from pydantic import BaseModel
from langchain_google_genai import ChatGoogleGenerativeAI
from dotenv import load_dotenv

load_dotenv()

router = APIRouter()

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY")
CHAT_MODEL = os.getenv("CHAT_MODEL", "gemini-2.5-flash")

class SubmittedDocument(BaseModel):
    name: str
    content_summary: str

class PrevalidationIn(BaseModel):
    session_id: str
    selected_approvals: List[str]
    submitted_documents: List[SubmittedDocument]

class ItemizedScore(BaseModel):
    approval: str
    score: int
    rationale: str

class PrevalidationOut(BaseModel):
    session_id: str
    overall_score: float
    missing_items: List[str]
    itemized_scores: List[ItemizedScore]

class PrevalidationState(TypedDict):
    selected_approvals: List[str]
    submitted_documents: List[Dict[str, str]]
    itemized_scores: List[Dict[str, Any]]
    missing_items: List[str]
    overall_score: float

def get_chat_model(temperature=0.0):
    return ChatGoogleGenerativeAI(model=CHAT_MODEL, temperature=temperature)

SYSTEM_SCORING_INSTRUCTIONS = """
You are a Regulatory Compliance Auditor. Your task is to pre-validate an applicant's submitted documents against the required approvals.
Score the completeness for each approval on a scale of 0-4:
0 = No required documents submitted.
1 = Emerging (some irrelevant or minimal documents).
2 = Defined (some required documents submitted, but missing key ones).
3 = Measured (most required documents submitted, minor gaps).
4 = Optimized (all required documents submitted and perfectly match the approval requirements).

Additionally, list any missing items or documents that are required for the approval but not submitted.

Output ONLY a JSON list of objects:
[
  {
    "approval": "Approval Name",
    "score": int,
    "rationale": "Short explanation",
    "missing_items": ["Missing Doc 1", "Missing Doc 2"]
  }
]
"""

def score_documents(state: PrevalidationState):
    llm = get_chat_model(temperature=0)
    
    user_prompt = f"""
Selected Approvals:
{json.dumps(state['selected_approvals'])}

Submitted Documents (Name and Summary):
{json.dumps(state['submitted_documents'])}
"""

    try:
        from langchain_core.messages import SystemMessage, HumanMessage
        messages = [
            SystemMessage(content=SYSTEM_SCORING_INSTRUCTIONS),
            HumanMessage(content=user_prompt)
        ]
        response = llm.invoke(messages)
        
        # Ensure response is a string
        if isinstance(response.content, list):
            text_parts = []
            for part in response.content:
                if isinstance(part, str):
                    text_parts.append(part)
                elif isinstance(part, dict) and "text" in part:
                    text_parts.append(part["text"])
            text = "".join(text_parts)
        else:
            text = str(response.content)
        
        # Clean JSON block
        if text.startswith("```json"):
            text = text[7:-3].strip()
        elif text.startswith("```"):
            text = text[3:-3].strip()
            
        data = json.loads(text)
        if not isinstance(data, list):
            data = [data]
            
        state['itemized_scores'] = data
        return state
    except Exception as exc:
        print(f"Error scoring documents: {exc}")
        state['itemized_scores'] = []
        return state

def compile_results(state: PrevalidationState):
    itemized = state.get("itemized_scores", [])
    total_score = sum(item.get("score", 0) for item in itemized)
    count = len(itemized)
    
    overall_score = round(total_score / count, 2) if count > 0 else 0.0
    state["overall_score"] = overall_score
    
    missing = []
    for item in itemized:
        missing_docs = item.get("missing_items", [])
        if missing_docs:
            for doc in missing_docs:
                missing.append(f"{item.get('approval', 'Unknown')}: {doc}")
                
    state["missing_items"] = missing
    return state

def build_graph():
    graph = StateGraph(PrevalidationState)
    graph.add_node("score", score_documents)
    graph.add_node("compile", compile_results)
    
    graph.set_entry_point("score")
    graph.add_edge("score", "compile")
    graph.add_edge("compile", END)
    
    return graph.compile()

_graph = build_graph()

@router.post("/prevalidate", response_model=PrevalidationOut)
async def run_prevalidate(payload: PrevalidationIn):
    if not GOOGLE_API_KEY:
        submitted_text = " ".join(
            f"{doc.name} {doc.content_summary}" for doc in payload.submitted_documents
        ).lower()
        itemized_scores = []
        missing_items = []
        for approval in payload.selected_approvals:
            approval_terms = [term for term in approval.lower().replace("/", " ").split() if len(term) > 3]
            matches = sum(1 for term in approval_terms if term in submitted_text)
            score = 3 if matches else 2 if payload.submitted_documents else 0
            rationale = "Local fallback matched submitted document summaries." if matches else "Local fallback found partial documentation only."
            if score < 4:
                missing_items.append(f"{approval}: Department-specific supporting evidence")
            itemized_scores.append(ItemizedScore(approval=approval, score=score, rationale=rationale))

        overall_score = round(
            sum(item.score for item in itemized_scores) / len(itemized_scores),
            2
        ) if itemized_scores else 0.0
        return PrevalidationOut(
            session_id=payload.session_id,
            overall_score=overall_score,
            missing_items=missing_items,
            itemized_scores=itemized_scores,
        )

    inputs: PrevalidationState = {
        "selected_approvals": payload.selected_approvals,
        "submitted_documents": [doc.model_dump() for doc in payload.submitted_documents],
        "itemized_scores": [],
        "missing_items": [],
        "overall_score": 0.0
    }

    try:
        result = _graph.invoke(inputs)
        
        itemized_scores = []
        for item in result.get("itemized_scores", []):
            itemized_scores.append(ItemizedScore(
                approval=item.get("approval", ""),
                score=item.get("score", 0),
                rationale=item.get("rationale", "")
            ))
            
        return PrevalidationOut(
            session_id=payload.session_id,
            overall_score=result.get("overall_score", 0.0),
            missing_items=result.get("missing_items", []),
            itemized_scores=itemized_scores
        )
    except Exception as exc:
        print(f"Prevalidation Error: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))
