from django.urls import path

from . import staff_views, views

urlpatterns = [
    path('session/', views.session, name='session'),
    path('availability/', views.availability, name='availability'),
    path('loans/', views.create_loan, name='create_loan'),
    path('loans/confirm/', views.confirm_loan, name='confirm_loan'),
    path('loans/manage/', views.manage_loan, name='manage_loan'),
    path('loans/upcoming/', views.upcoming, name='upcoming'),
    path('loans/<int:loan_id>/cancel-request/', views.cancel_request, name='cancel_request'),

    path('staff/login/', staff_views.login_request, name='staff_login'),
    path('staff/enter/', staff_views.login_enter, name='staff_enter'),
    path('staff/logout/', staff_views.logout_view, name='staff_logout'),
    path('staff/approval/', staff_views.approval_list, name='approval_list'),
    path('staff/loans/<int:loan_id>/approve/', staff_views.approve, name='approve'),
    path('staff/loans/<int:loan_id>/reject/', staff_views.reject, name='reject'),
    path('staff/loans/<int:loan_id>/cancel/', staff_views.cancel, name='staff_cancel'),
    path('staff/loans/<int:loan_id>/edit/', staff_views.edit, name='staff_edit'),
    path('staff/desk/', staff_views.desk_list, name='desk_list'),
    path('staff/loans/<int:loan_id>/deliver/', staff_views.deliver, name='deliver'),
    path('staff/loans/<int:loan_id>/return/', staff_views.give_back, name='return'),
    path('staff/inventory/', staff_views.inventory, name='inventory'),
]
