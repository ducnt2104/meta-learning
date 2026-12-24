use crate::config::AppConfig;
use crate::error::{AppError, AppResult};
use lettre::message::{header::ContentType, Mailbox, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OtpPurpose {
    Register,
    ResetPassword,
}

impl OtpPurpose {
    pub fn as_str(self) -> &'static str {
        match self {
            OtpPurpose::Register => "register",
            OtpPurpose::ResetPassword => "reset_password",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "register" | "signup" | "sign_up" => Some(OtpPurpose::Register),
            "reset_password" | "reset" | "forgot_password" => Some(OtpPurpose::ResetPassword),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmailProvider {
    Resend,
    Smtp,
}

pub struct EmailService {
    config: Arc<AppConfig>,
    http: reqwest::Client,
}

impl EmailService {
    pub fn new(config: Arc<AppConfig>) -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(20))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { config, http }
    }

    pub async fn send_otp(
        &self,
        to_email: &str,
        otp_code: &str,
        purpose: OtpPurpose,
        recipient_name: Option<&str>,
    ) -> AppResult<EmailProvider> {
        let (subject, html_body, text_body) =
            render_otp_email(otp_code, purpose, recipient_name, &self.config.app_public_url);

        let mut last_err: Option<String> = None;

        // 1. Primary transport: Resend HTTPS API
        if let Some(ref api_key) = self.config.resend_api_key {
            match self
                .send_via_resend(api_key, to_email, &subject, &html_body, &text_body)
                .await
            {
                Ok(()) => {
                    tracing::info!(
                        provider = "resend",
                        purpose = purpose.as_str(),
                        "Sent OTP email successfully"
                    );
                    return Ok(EmailProvider::Resend);
                }
                Err(err) => {
                    tracing::warn!(
                        provider = "resend",
                        error = %err,
                        "Resend email delivery failed; checking SMTP fallback"
                    );
                    last_err = Some(err);
                }
            }
        }

        // 2. Fallback transport: SMTP via lettre (STARTTLS / TLS rustls)
        if let (Some(host), Some(user), Some(pass)) = (
            self.config.smtp_host.as_deref(),
            self.config.smtp_user.as_deref(),
            self.config.smtp_pass.as_deref(),
        ) {
            let from_addr = self
                .config
                .smtp_from
                .as_deref()
                .unwrap_or(&self.config.resend_from_email);
            match send_via_smtp(
                host,
                self.config.smtp_port,
                user,
                pass,
                from_addr,
                to_email,
                &subject,
                &html_body,
                &text_body,
            )
            .await
            {
                Ok(()) => {
                    tracing::info!(
                        provider = "smtp",
                        purpose = purpose.as_str(),
                        "Sent OTP email successfully via SMTP"
                    );
                    return Ok(EmailProvider::Smtp);
                }
                Err(err) => {
                    tracing::error!(provider = "smtp", error = %err, "SMTP email delivery failed");
                    last_err = Some(err);
                }
            }
        }

        if let Some(err) = last_err {
            tracing::error!(error = %err, "All configured email providers failed");
            Err(AppError::ServiceUnavailable {
                code: "EMAIL_DELIVERY_FAILED",
                message: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau ít phút hoặc liên hệ Đội ngũ DNT (dongnaitechnology.vn@gmail.com).".to_string(),
            })
        } else {
            Err(AppError::ServiceUnavailable {
                code: "EMAIL_NOT_CONFIGURED",
                message: "Hệ thống gửi email OTP chưa được cấu hình (RESEND_API_KEY hoặc SMTP). Vui lòng liên hệ Đội ngũ DNT qua dongnaitechnology.vn@gmail.com.".to_string(),
            })
        }
    }

    async fn send_via_resend(
        &self,
        api_key: &str,
        to_email: &str,
        subject: &str,
        html_body: &str,
        text_body: &str,
    ) -> Result<(), String> {
        let payload = json!({
            "from": self.config.resend_from_email,
            "to": [to_email],
            "subject": subject,
            "html": html_body,
            "text": text_body,
        });

        let resp = self
            .http
            .post("https://api.resend.com/emails")
            .bearer_auth(api_key)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Resend HTTP error: {e}"))?;

        let status = resp.status();
        if status.is_success() {
            Ok(())
        } else {
            let body = resp.text().await.unwrap_or_default();
            Err(format!("Resend HTTP {}: {}", status.as_u16(), body))
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn send_via_smtp(
    host: &str,
    port: u16,
    user: &str,
    pass: &str,
    from_addr: &str,
    to_email: &str,
    subject: &str,
    html_body: &str,
    text_body: &str,
) -> Result<(), String> {
    let from_mb: Mailbox = from_addr
        .parse()
        .map_err(|e| format!("Địa chỉ SMTP_FROM không hợp lệ: {e}"))?;
    let to_mb: Mailbox = to_email
        .parse()
        .map_err(|e| format!("Địa chỉ email người nhận không hợp lệ: {e}"))?;

    let email = Message::builder()
        .from(from_mb)
        .to(to_mb)
        .subject(subject)
        .multipart(
            MultiPart::alternative()
                .singlepart(
                    SinglePart::builder()
                        .header(ContentType::TEXT_PLAIN)
                        .body(text_body.to_string()),
                )
                .singlepart(
                    SinglePart::builder()
                        .header(ContentType::TEXT_HTML)
                        .body(html_body.to_string()),
                ),
        )
        .map_err(|e| format!("Lỗi dựng email MIME: {e}"))?;

    let creds = Credentials::new(user.to_string(), pass.to_string());
    let builder = if port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(host)
            .map_err(|e| format!("Lỗi cấu hình SMTP TLS relay: {e}"))?
            .port(port)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(host)
            .map_err(|e| format!("Lỗi cấu hình SMTP STARTTLS relay: {e}"))?
            .port(port)
    };

    let mailer = builder
        .credentials(creds)
        .timeout(Some(Duration::from_secs(15)))
        .build();

    mailer
        .send(email)
        .await
        .map_err(|e| format!("Lỗi gửi email qua SMTP: {e}"))?;
    Ok(())
}

fn escape_html(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

/// Renders branded Vietnamese HTML + plain-text OTP email templates for MetaLearn AI — Đội ngũ DNT.
pub fn render_otp_email(
    otp_code: &str,
    purpose: OtpPurpose,
    recipient_name: Option<&str>,
    app_public_url: &str,
) -> (String, String, String) {
    let greeting = match recipient_name.map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => format!("Xin chào <strong>{}</strong>,", escape_html(name)),
        None => "Xin chào bạn,".to_string(),
    };
    let plain_greeting = match recipient_name.map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => format!("Xin chào {name},"),
        None => "Xin chào bạn,".to_string(),
    };

    let (subject, headline, lead, action_note) = match purpose {
        OtpPurpose::Register => (
            "[MetaLearn AI] Mã OTP xác thực đăng ký tài khoản".to_string(),
            "Xác thực địa chỉ Email đăng ký",
            "Cảm ơn bạn đã đăng ký học tập và giảng dạy trên nền tảng <strong>MetaLearn AI</strong>. Vui lòng nhập mã OTP 6 chữ số dưới đây để hoàn tất kích hoạt tài khoản:",
            "Nếu bạn không thực hiện yêu cầu đăng ký này, bạn có thể yên tâm bỏ qua email này.",
        ),
        OtpPurpose::ResetPassword => (
            "[MetaLearn AI] Mã OTP đặt lại mật khẩu".to_string(),
            "Yêu cầu đặt lại mật khẩu",
            "Chúng tôi đã nhận được yêu cầu đặt lại mật khẩu cho tài khoản <strong>MetaLearn AI</strong> gắn với email này. Sử dụng mã OTP 6 chữ số bên dưới để tạo mật khẩu mới:",
            "Vì lý do an toàn, tuyệt đối không chia sẻ mã này cho bất kỳ ai. Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.",
        ),
    };

    let safe_otp = escape_html(otp_code);
    let safe_url = escape_html(app_public_url);

    let html = format!(
        r#"<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7fb;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 8px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#0f766e 0%,#0369a1 100%);padding:24px 28px;text-align:left;">
              <div style="font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">MetaLearn AI</div>
              <div style="font-size:13px;color:#ccfbf1;margin-top:4px;">Phát triển bởi Đội ngũ DNT — Nền tảng Học tập &amp; Khảo thí Thông minh</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.35;color:#0f172a;">{headline}</h1>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#334155;">{greeting}</p>
              <p style="margin:0 0 22px 0;font-size:15px;line-height:1.65;color:#334155;">{lead}</p>
              <div style="background-color:#f0fdfa;border:2px dashed #0d9488;border-radius:14px;padding:20px;text-align:center;margin:0 0 22px 0;">
                <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.12em;color:#0f766e;margin-bottom:8px;">Mã xác thực OTP (hiệu lực 5 phút)</div>
                <div style="font-size:36px;font-weight:800;letter-spacing:0.28em;color:#0f172a;font-family:'Courier New',Courier,monospace;">{safe_otp}</div>
              </div>
              <p style="margin:0 0 14px 0;font-size:13.5px;line-height:1.6;color:#475569;">
                Mã có hiệu lực trong vòng <strong>5 phút</strong> và chỉ sử dụng được một lần (tối đa 5 lần nhập sai).
              </p>
              <p style="margin:0 0 20px 0;font-size:13.5px;line-height:1.6;color:#64748b;">{action_note}</p>
              <div style="text-align:center;margin-top:8px;">
                <a href="{safe_url}" style="display:inline-block;padding:10px 22px;background-color:#0f766e;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">Truy cập MetaLearn AI</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 28px;font-size:12px;line-height:1.65;color:#64748b;">
              <div style="font-weight:600;color:#334155;margin-bottom:4px;">© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.</div>
              <div>Địa chỉ: Xã Nam Cát Tiên, Thành phố Đồng Nai</div>
              <div>Email hỗ trợ: <a href="mailto:dongnaitechnology.vn@gmail.com" style="color:#0369a1;text-decoration:none;">dongnaitechnology.vn@gmail.com</a> &nbsp;|&nbsp; Hotline: <strong>0332484932</strong></div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"#
    );

    let text = format!(
        "{plain_greeting}\n\n\
        {headline} — MetaLearn AI (Đội ngũ DNT)\n\n\
        Mã OTP 6 chữ số của bạn là: {otp_code}\n\
        Mã có hiệu lực trong 5 phút và chỉ dùng một lần.\n\n\
        {action_note}\n\n\
        Truy cập: {app_public_url}\n\
        --\n\
        © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.\n\
        Địa chỉ: Xã Nam Cát Tiên, Thành phố Đồng Nai\n\
        Email: dongnaitechnology.vn@gmail.com | Hotline: 0332484932"
    );

    (subject, html, text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_branded_vietnamese_otp_templates() {
        let (subj_reg, html_reg, text_reg) = render_otp_email(
            "482910",
            OtpPurpose::Register,
            Some("Nguyễn Minh <An>"),
            "https://metalearn.vn",
        );
        assert!(subj_reg.contains("MetaLearn AI"));
        assert!(html_reg.contains("482910"));
        assert!(html_reg.contains("Nguyễn Minh &lt;An&gt;"));
        assert!(html_reg.contains("© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền."));
        assert!(html_reg.contains("Xã Nam Cát Tiên, Thành phố Đồng Nai"));
        assert!(html_reg.contains("dongnaitechnology.vn@gmail.com"));
        assert!(html_reg.contains("0332484932"));
        assert!(text_reg.contains("482910"));

        let (subj_rst, html_rst, _) = render_otp_email(
            "110293",
            OtpPurpose::ResetPassword,
            None,
            "https://metalearn.vn",
        );
        assert!(subj_rst.contains("đặt lại mật khẩu"));
        assert!(html_rst.contains("110293"));
    }
}
