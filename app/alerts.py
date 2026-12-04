from email.message import EmailMessage
import smtplib
from typing import Optional
import httpx
from app.config import settings


def format_failure_message(
    dag_id: str, dag_run_id: str, task_id: str, attempt: int, error: str
) -> str:
    return (
        f"[PyFlow Alert] DAG '{dag_id}' (run={dag_run_id}) failed at task "
        f"'{task_id}' after {attempt} attempt(s). Error: {error}"
    )


def send_failure_alert(
    dag_id: str,
    dag_run_id: str,
    task_id: str,
    attempt: int,
    error: str,
    webhook_url: Optional[str] = None,
    email_to: Optional[str] = None,
) -> dict:
    """Send failure notification to webhook (Slack/Discord) and/or SMTP email."""
    message = format_failure_message(dag_id, dag_run_id, task_id, attempt, error)
    print(f"ALERT: {message}")

    channels: list[str] = ["log"]
    target_webhook = webhook_url if webhook_url is not None else settings.alert_webhook_url
    target_email = email_to if email_to is not None else settings.alert_email_to

    if target_webhook:
        try:
            resp = httpx.post(target_webhook, json={"text": message}, timeout=5.0)
            resp.raise_for_status()
            channels.append("webhook")
        except Exception as exc:
            print(f"Webhook alert failed: {exc}")

    if target_email and settings.smtp_host:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"[PyFlow] Task Failed: {dag_id}.{task_id}"
            msg["From"] = "pyflow@localhost"
            msg["To"] = target_email
            msg.set_content(message)
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=5) as srv:
                srv.send_message(msg)
            channels.append("email")
        except Exception as exc:
            print(f"Email alert failed: {exc}")

    return {"message": message, "channels": channels}
