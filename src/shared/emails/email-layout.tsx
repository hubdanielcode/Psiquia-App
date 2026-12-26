import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { LEGAL_OPERATOR } from "@/shared/content/legal";

interface PsiquiaEmailLayoutProps {
  previewText: string;
  heading: string;
  ctaLabel?: string;
  ctaUrl?: string;
  children: React.ReactNode;
}

export function PsiquiaEmailLayout({
  previewText,
  heading,
  ctaLabel,
  ctaUrl,
  children,
}: PsiquiaEmailLayoutProps) {
  return (
    <Html lang="pt-BR">
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          {/* Main Card */}
          <Section style={cardStyle}>
            {/* Official Logo inside white card, top, no visible box */}
            <Section style={logoInCardStyle}>
              <Img
                src="cid:psiquia-logo"
                width={180}
                height={48}
                alt="Psiquia"
                style={{ display: "block", border: 0, outline: "none" }}
              />
            </Section>

            <Heading as="h1" style={headingStyle}>
              {heading}
            </Heading>

            {children}

            {ctaLabel && ctaUrl && (
              <>
                <Section style={{ marginTop: "24px", marginBottom: "20px" }}>
                  <Button href={ctaUrl} style={buttonStyle}>
                    {ctaLabel}
                  </Button>
                </Section>
                <Text style={fallbackLabelStyle}>
                  Se o botão não funcionar, copie e cole o link abaixo no seu navegador:
                </Text>
                <Text style={fallbackLinkStyle}>
                  <Link href={ctaUrl} style={{ color: "#005EFF", wordBreak: "break-all" }}>
                    {ctaUrl}
                  </Link>
                </Text>
              </>
            )}

            <Hr style={hrStyle} />

            {/* Support */}
            <Text style={supportStyle}>
              Precisa de ajuda? Fale com nosso suporte pelo e-mail{" "}
              <Link href={`mailto:${LEGAL_OPERATOR.supportEmail}`} style={{ color: "#005EFF" }}>
                {LEGAL_OPERATOR.supportEmail}
              </Link>
              .
            </Text>
          </Section>

          {/* Footer */}
          <Section style={footerSectionStyle}>
            <Text style={footerTextStyle}>
              Psiquia — Agenda e gestão clínica com privacidade e segurança.
            </Text>
            <Text style={footerTextStyle}>
              Este é um e-mail automático enviado pela plataforma Psiquia.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const bodyStyle: React.CSSProperties = {
  backgroundColor: "#F5F8FD",
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  margin: 0,
  padding: "32px 16px",
};

const containerStyle: React.CSSProperties = {
  maxWidth: "560px",
  margin: "0 auto",
};

const logoInCardStyle: React.CSSProperties = {
  paddingBottom: "20px",
  textAlign: "left",
};

const cardStyle: React.CSSProperties = {
  backgroundColor: "#FFFFFF",
  border: "1px solid #DFE6F2",
  borderRadius: "16px",
  padding: "32px 28px",
};

const headingStyle: React.CSSProperties = {
  color: "#0F1D3A",
  fontSize: "20px",
  fontWeight: 700,
  lineHeight: "28px",
  margin: "0 0 16px 0",
};

const buttonStyle: React.CSSProperties = {
  backgroundColor: "#005EFF",
  borderRadius: "10px",
  color: "#FFFFFF",
  display: "inline-block",
  fontSize: "14px",
  fontWeight: 600,
  padding: "12px 24px",
  textDecoration: "none",
};

const fallbackLabelStyle: React.CSSProperties = {
  color: "#51607A",
  fontSize: "12px",
  lineHeight: "18px",
  margin: "0 0 4px 0",
};

const fallbackLinkStyle: React.CSSProperties = {
  fontSize: "12px",
  lineHeight: "18px",
  margin: "0 0 8px 0",
};

const hrStyle: React.CSSProperties = {
  borderColor: "#DFE6F2",
  margin: "24px 0 16px 0",
};

const supportStyle: React.CSSProperties = {
  color: "#51607A",
  fontSize: "12px",
  lineHeight: "18px",
  margin: 0,
};

const footerSectionStyle: React.CSSProperties = {
  paddingTop: "16px",
  textAlign: "center",
};

const footerTextStyle: React.CSSProperties = {
  color: "#51607A",
  fontSize: "11px",
  lineHeight: "16px",
  margin: "0 0 4px 0",
};
