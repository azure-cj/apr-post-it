/**
 * Marketing: ready-made posts for Facebook, in three places. Virtual office
 * (the office space for rent), Hiring (intern job posts) and Company (posts
 * about Alpha Premier Realty itself). Each card shows a few of its posters.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../state/routes';
import { canManage } from '@/core/types';
import { useUser } from '../../state';
import { photoUrl } from './shared';
import { ScaledArt } from './parts';
import { DESIGNS } from './hiring/designs';
import { ORDER, ROLES, SHARED } from './hiring/roles';
import { loadHiring } from './hiring/HiringScreen';
import { COMPANY_DESIGNS } from './company/designs';
import { loadCompany } from './company/CompanyScreen';
import './marketing.css';

export function MarketingScreen() {
  const canEdit = canManage(useUser());
  const { roles, shared } = useMemo(() => (canEdit ? loadHiring() : { roles: ROLES, shared: SHARED }), [canEdit]);
  const company = useMemo(loadCompany, []);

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
          <Link className="mk-card" to={paths.virtualOffice}>
            <span className="mk-card__pic mk-card__pic--photo" style={{ backgroundImage: `url("${photoUrl('prestige-boardroom')}")` }} aria-hidden="true">
              <span className="mk-card__tag">12 designs</span>
            </span>
            <span className="mk-card__text">
              <span className="mk-card__title">Virtual office</span>
              <span className="mk-card__about">Office space for rent in Ortigas. The posting text, and posters for the feed, stories and print.</span>
              <span className="mk-card__go">Open Virtual office →</span>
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
