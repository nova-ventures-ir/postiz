'use client';

import { FC, useCallback, useEffect } from 'react';
import {
  PostComment,
  withProvider,
} from '@gitroom/frontend/components/new-launch/providers/high.order.provider';
import { GmbSettingsDto } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/gmb.settings.dto';
import { useSettings } from '@gitroom/frontend/components/launches/helpers/use.values';
import { Input } from '@gitroom/react/form/input';
import { Select } from '@gitroom/react/form/select';
import { useWatch } from 'react-hook-form';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

const topicTypes = [
  { label: 'gmb_standard_update', fallback: 'Standard Update', value: 'STANDARD' },
  { label: 'gmb_event', fallback: 'Event', value: 'EVENT' },
  { label: 'gmb_offer', fallback: 'Offer', value: 'OFFER' },
];

const callToActionTypes = [
  { label: 'gmb_none', fallback: 'None', value: 'NONE' },
  { label: 'gmb_book', fallback: 'Book', value: 'BOOK' },
  { label: 'gmb_order_online', fallback: 'Order Online', value: 'ORDER' },
  { label: 'gmb_shop', fallback: 'Shop', value: 'SHOP' },
  { label: 'gmb_learn_more', fallback: 'Learn More', value: 'LEARN_MORE' },
  { label: 'gmb_sign_up', fallback: 'Sign Up', value: 'SIGN_UP' },
  { label: 'gmb_get_offer', fallback: 'Get Offer', value: 'GET_OFFER' },
  { label: 'gmb_call', fallback: 'Call', value: 'CALL' },
];

const GmbSettings: FC = () => {
  const t = useT();
  const { register, control } = useSettings();
  const topicType = useWatch({ control, name: 'topicType' });
  const callToActionType = useWatch({ control, name: 'callToActionType' });

  return (
    <div className="flex flex-col gap-[10px]">
      <Select
        label={t('gmb_post_type', 'Post Type')}
        {...register('topicType', {
          value: 'STANDARD',
        })}
      >
        {topicTypes.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.label, item.fallback)}
          </option>
        ))}
      </Select>

      <Select
        label={t('gmb_call_to_action', 'Call to Action')}
        {...register('callToActionType', {
          value: 'NONE',
        })}
      >
        {callToActionTypes.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.label, item.fallback)}
          </option>
        ))}
      </Select>

      {callToActionType &&
        callToActionType !== 'NONE' &&
        callToActionType !== 'CALL' && (
          <Input
            label={t('gmb_call_to_action_url', 'Call to Action URL')}
            placeholder="https://example.com"
            {...register('callToActionUrl')}
          />
        )}

      {topicType === 'EVENT' && (
        <div className="flex flex-col gap-[10px] mt-[10px] p-[15px] border border-input rounded-[8px]">
          <div className="text-[14px] font-medium mb-[5px]">
            {t('event_details', 'Event Details')}
          </div>
          <Input
            label={t('gmb_event_title', 'Event Title')}
            placeholder={t('placeholder_event_name', 'Event name')}
            {...register('eventTitle')}
          />
          <div className="grid grid-cols-2 gap-[10px]">
            <Input
              label={t('gmb_start_date', 'Start Date')}
              type="date"
              {...register('eventStartDate')}
            />
            <Input
              label={t('gmb_end_date', 'End Date')}
              type="date"
              {...register('eventEndDate')}
            />
          </div>
          <div className="grid grid-cols-2 gap-[10px]">
            <Input
              label={t('gmb_start_time', 'Start Time (optional)')}
              type="time"
              {...register('eventStartTime')}
            />
            <Input
              label={t('gmb_end_time', 'End Time (optional)')}
              type="time"
              {...register('eventEndTime')}
            />
          </div>
        </div>
      )}

      {topicType === 'OFFER' && (
        <div className="flex flex-col gap-[10px] mt-[10px] p-[15px] border border-input rounded-[8px]">
          <div className="text-[14px] font-medium mb-[5px]">
            {t('offer_details', 'Offer Details')}
          </div>
          <Input
            label={t('gmb_coupon_code', 'Coupon Code (optional)')}
            placeholder="SAVE20"
            {...register('offerCouponCode')}
          />
          <Input
            label={t('gmb_redeem_url', 'Redeem Online URL (optional)')}
            placeholder="https://example.com/redeem"
            {...register('offerRedeemUrl')}
          />
          <Input
            label={t('gmb_terms', 'Terms & Conditions (optional)')}
            placeholder={t('placeholder_valid_until', 'Valid until...')}
            {...register('offerTerms')}
          />
        </div>
      )}
    </div>
  );
};

export default withProvider({
  postComment: PostComment.POST,
  minimumCharacters: [],
  SettingsComponent: GmbSettings,
  CustomPreviewComponent: undefined,
  dto: GmbSettingsDto,
  maximumCharacters: 1500,
});
