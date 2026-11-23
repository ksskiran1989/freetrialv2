import { test as base, expect } from '@playwright/test';
import { AccountDashboardPage } from '../pages/accountDashboardPage';
import { BillingDetailsPage } from '../pages/billingDetailsPage';
import { EmailCapturePage } from '../pages/emailCapturePage';
import { EmailVerificationPage } from '../pages/emailVerificationPage';
import { LoginPage } from '../pages/loginPage';
import { PaymentPage } from '../pages/paymentPage';
import { PortalDashboardPage } from '../pages/portalDashboardPage';
import { ProductsAndPlansPage } from '../pages/productsAndPlansPage';
import { SubscriptionPortalPage } from '../pages/subscriptionPortalPage';

interface PageObjects {
  emailCapture: EmailCapturePage;
  emailVerification: EmailVerificationPage;
  login: LoginPage;
  productsAndPlans: ProductsAndPlansPage;
  billingDetails: BillingDetailsPage;
  payment: PaymentPage;
  account: AccountDashboardPage;
  portalDashboard: PortalDashboardPage;
  subscriptionPortal: SubscriptionPortalPage;
}

export const test = base.extend<{ pages: PageObjects }>({
  pages: async ({ page }, use) => {
    await use({
      emailCapture: new EmailCapturePage(page),
      emailVerification: new EmailVerificationPage(page),
      login: new LoginPage(page),
      productsAndPlans: new ProductsAndPlansPage(page),
      billingDetails: new BillingDetailsPage(page),
      payment: new PaymentPage(page),
      account: new AccountDashboardPage(page),
      portalDashboard: new PortalDashboardPage(page),
      subscriptionPortal: new SubscriptionPortalPage(page),
    });
  },
});

export { expect };
