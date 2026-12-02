/**
 * Marketing: ready-made posts for Facebook, in three places. Property
 * showcase (a post for each kind of property, from a real listing, with
 * Virtual office among them), Hiring (intern job posts) and Company (posts
 * about Alpha Premier Realty itself). Each card shows a few of its posters.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../state/routes';
import { canManage } from '@/core/types';
import { useUser } from '../../state';
import { ScaledArt } from './parts';
import { DESIGNS } from './hiring/designs';
import { ORDER, ROLES, SHARED } from './hiring/roles';
import { loadHiring } from './hiring/HiringScreen';
import { COMPANY_DESIGNS } from './company/designs';
import { loadCompany } from './company/CompanyScreen';
import { COMPANY_EMAIL } from './company/posts';
import { loadShowcase } from './showcase/ShowcaseScreen';
import { SHOWCASE_TYPES } from './showcase/types';
import './marketing.css';

export function MarketingScreen() {
  const canEdit = canManage(useUser());
  const { roles, shared } = useMemo(() => (canEdit ? loadHiring() : { roles: ROLES, shared: SHARED }), [canEdit]);
  const company = useMemo(loadCompany, []);
  const showcase = useMemo(loadShowcase, []);

  return (
    <div className="page mk-hub">
      <header className="page-header">
        <h1 className="page-header__title" tabIndex={-1}>
          Marketing
        </h1>
        <p className="page-header__description">Ready-made posts for Facebook: copy the text, then the picture.</p>
      </header>
      <ul className="mk-hub__cards">
        <li>
          <Link className="mk-card" to={paths.showcase}>
            <span className="mk-card__pic" aria-hidden="true">
              <span className="mk-card__fan">
                {(['cp-split', 'cp-arch', 'cp-quote'] as const).map((id, i) => {
                  const d = COMPANY_DESIGNS.find((x) => x.id === id) ?? COMPANY_DESIGNS[i]!;
                  const t = SHOWCASE_TYPES[[0, 4, 1][i]!]!;
                  return (
                    <span key={id} className={`mk-fan mk-fan--${i}`}>
                      <ScaledArt size={d.size} box={{ w: 150, h: 200 }}>
                        {d.draw({ post: showcase.posts[t.kind], email: COMPANY_EMAIL, kicker: t.label })}
                      </ScaledArt>
                    </span>
                  );
                })}
              </span>
              <span className="mk-card__tag">{SHOWCASE_TYPES.length} kinds, with Virtual office</span>
            </span>
            <span className="mk-card__text">
              <span className="mk-card__title">Property showcase</span>
              <span className="mk-card__about">A post for each kind of property: warehouses, offices, shops, homes and the virtual office. Made from a real listing's photo.</span>
              <span className="mk-card__go">Open Property showcase →</span>
            </span>
          </Link>
        </li>
        <li>
          <Link className="mk-card" to={paths.hiring}>
            <span className="mk-card__pic" aria-hidden="true">
              <span className="mk-card__fan">
                {(['mk-viral', 'it-terminal', 'hr-id'] as const).map((id, i) => {
                  const d = DESIGNS.find((x) => x.id === id) ?? DESIGNS[i]!;
                  return (
                    <span key={id} className={`mk-fan mk-fan--${i}`}>
                      <ScaledArt size={d.size} box={{ w: 150, h: 200 }}>
                        {d.draw({ role: roles[ORDER[i]!], shared, roles })}
                      </ScaledArt>
                    </span>
                  );
                })}
              </span>
              <span className="mk-card__tag">3 looks, {DESIGNS.length} designs</span>
            </span>
            <span className="mk-card__text">
              <span className="mk-card__title">Hiring</span>
              <span className="mk-card__about">Intern job posts for Marketing, IT and HR. A caption for each, and posters for the feed and stories.</span>
              <span className="mk-card__go">Open Hiring →</span>
            </span>
          </Link>
        </li>
        <li>
          <Link className="mk-card" to={paths.company}>
            <span className="mk-card__pic" aria-hidden="true">
              <span className="mk-card__fan">
                {(['cp-quote', 'cp-arch', 'cp-story'] as const).map((id, i) => {
                  const d = COMPANY_DESIGNS.find((x) => x.id === id) ?? COMPANY_DESIGNS[i]!;
                  return (
                    <span key={id} className={`mk-fan mk-fan--${i}`}>
                      <ScaledArt size={d.size} box={{ w: 150, h: 200 }}>
                        {d.draw({ post: company.posts[i]!, email: company.email })}
                      </ScaledArt>
                    </span>
                  );
                })}
              </span>
              <span className="mk-card__tag">
                {company.posts.length} posts, {COMPANY_DESIGNS.length} designs
              </span>
            </span>
            <span className="mk-card__text">
              <span className="mk-card__title">Company</span>
              <span className="mk-card__about">Posts about Alpha Premier Realty itself, with new quotes and captions from Claude. Posters in black and gold.</span>
              <span className="mk-card__go">Open Company →</span>
            </span>
          </Link>
        </li>
      </ul>
    </div>
  );
}
