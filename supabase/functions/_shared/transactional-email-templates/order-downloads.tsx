// order-downloads: sent once per paid order by _shared/order-email.ts.
// The system appends the unsubscribe footer; this template must not add one.
import * as React from 'npm:react@18.3.1'
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

const SITE_NAME = 'Living Life Balanced'

interface OrderDownloadsProps {
  productTitle?: string
  downloadUrl?: string
  buyerName?: string
}

const OrderDownloadsEmail = ({ productTitle, downloadUrl, buyerName }: OrderDownloadsProps) => {
  const title = productTitle?.trim() || 'your order'
  const name = buyerName?.trim()
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Your download page is ready.</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={card}>
            <Text style={brand}>{SITE_NAME}</Text>
            <Heading style={heading}>Thank you for your order</Heading>
            <Text style={text}>{name ? `Hi ${name},` : 'Hi,'}</Text>
            <Text style={text}>
              Your purchase of {title} is ready. Open your download page to get everything you bought.
            </Text>
            {downloadUrl ? (
              <Section style={buttonRow}>
                <Button href={downloadUrl} style={button}>
                  Open your downloads
                </Button>
              </Section>
            ) : null}
            <Text style={text}>
              The page works without signing in. Bookmark it and come back any time to download again.
              Please keep the link to yourself, since it is tied to your order.
            </Text>
            <Text style={text}>
              If this is your first order, we also sent a separate invitation to create an account so you
              can watch inside the site. That part is optional.
            </Text>
            <Text style={signoff}>The {SITE_NAME} team</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: OrderDownloadsEmail,
  subject: (data: Record<string, any>) =>
    `Your ${typeof data?.productTitle === 'string' && data.productTitle.trim() ? data.productTitle.trim() : 'order'} downloads`,
  displayName: 'Order downloads',
  previewData: {
    productTitle: 'Balanced Living Blueprint',
    downloadUrl: 'https://learn.livinglifebalancedllb.com/checkout/success?session_id=cs_test_preview',
    buyerName: 'Jane',
  },
} satisfies TemplateEntry

const PLUM = '#24151C'
const IVORY = '#E8DDCF'
const BRASS = '#B58A4A'
const serif = "Cinzel, 'Palatino Linotype', Palatino, Georgia, serif"
const sans = "Montserrat, 'Segoe UI', Arial, sans-serif"

const main = { backgroundColor: '#ffffff', fontFamily: sans, margin: '0', padding: '24px 0' }
const container = { maxWidth: '560px', margin: '0 auto', padding: '0 16px' }
const card = { backgroundColor: IVORY, borderRadius: '4px', padding: '36px 32px' }
const brand = {
  color: BRASS,
  fontFamily: sans,
  fontSize: '11px',
  fontWeight: 600,
  letterSpacing: '0.18em',
  textTransform: 'uppercase' as const,
  margin: '0 0 20px',
}
const heading = {
  color: PLUM,
  fontFamily: serif,
  fontSize: '26px',
  fontWeight: 500,
  lineHeight: '1.25',
  margin: '0 0 24px',
}
const text = { color: PLUM, fontFamily: sans, fontSize: '15px', lineHeight: '1.65', margin: '0 0 16px' }
const buttonRow = { margin: '28px 0' }
const button = {
  backgroundColor: BRASS,
  borderRadius: '2px',
  color: PLUM,
  display: 'inline-block',
  fontFamily: sans,
  fontSize: '13px',
  fontWeight: 600,
  letterSpacing: '0.12em',
  padding: '14px 28px',
  textDecoration: 'none',
  textTransform: 'uppercase' as const,
}
const signoff = { ...text, margin: '28px 0 0' }
